
-- =========================================================
-- SCHOOL MANAGER PRO
-- MIGRATION 001 : FONDATIONS DU SYSTEME
-- PostgreSQL / Supabase
-- Version 1.0
-- =========================================================

-- =========================================================
-- 1. TYPES ENUM
-- =========================================================

CREATE TYPE public.school_status AS ENUM (
    'active',
    'suspended',
    'archived'
);

CREATE TYPE public.school_role AS ENUM (
    'school_admin',
    'secretary',
    'cashier'
);

CREATE TYPE public.membership_status AS ENUM (
    'active',
    'suspended'
);

CREATE TYPE public.device_status AS ENUM (
    'active',
    'revoked',
    'blocked'
);

CREATE TYPE public.device_session_status AS ENUM (
    'active',
    'closed',
    'revoked'
);

-- =========================================================
-- 2. PROFILS UTILISATEURS
-- =========================================================

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY
        REFERENCES auth.users(id) ON DELETE CASCADE,

    full_name TEXT NOT NULL DEFAULT '',

    phone TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Création automatique du profil après inscription
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO public.profiles (
        id,
        full_name
    )
    VALUES (
        NEW.id,
        COALESCE(
            NEW.raw_user_meta_data ->> 'full_name',
            ''
        )
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created
ON auth.users;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();

-- =========================================================
-- 3. ETABLISSEMENTS SCOLAIRES
-- =========================================================

CREATE TABLE public.schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,

    code TEXT NOT NULL UNIQUE,

    status public.school_status
        NOT NULL DEFAULT 'active',

    timezone TEXT NOT NULL
        DEFAULT 'Africa/Kinshasa',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT school_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT school_code_not_empty
        CHECK (length(trim(code)) > 0)
);

-- =========================================================
-- 4. ADMINISTRATEURS DE LA PLATEFORME
-- =========================================================

CREATE TABLE public.platform_admins (
    user_id UUID PRIMARY KEY
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cette table ne sera pas modifiable directement
-- par les utilisateurs ordinaires.
-- Le premier super administrateur sera ajouté
-- manuellement depuis le SQL Editor.

-- =========================================================
-- 5. ROLES DES UTILISATEURS DANS LES ECOLES
-- =========================================================

CREATE TABLE public.school_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    school_id UUID NOT NULL
        REFERENCES public.schools(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    role public.school_role NOT NULL,

    status public.membership_status
        NOT NULL DEFAULT 'active',

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (school_id, user_id),

    UNIQUE (id, school_id)
);

CREATE INDEX idx_memberships_user
ON public.school_memberships(user_id);

CREATE INDEX idx_memberships_school
ON public.school_memberships(school_id);

-- =========================================================
-- 6. APPAREILS AUTORISES
-- =========================================================

CREATE TABLE public.devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    school_id UUID NOT NULL,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    device_key UUID NOT NULL,

    label TEXT NOT NULL,

    platform TEXT NOT NULL DEFAULT 'other',

    status public.device_status
        NOT NULL DEFAULT 'active',

    first_registered_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    last_seen_at TIMESTAMPTZ,

    revoked_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (school_id, user_id)
        REFERENCES public.school_memberships(school_id, user_id)
        ON DELETE RESTRICT,

    UNIQUE (school_id, device_key),

    UNIQUE (id, school_id, user_id),

    CONSTRAINT valid_device_platform
        CHECK (
            platform IN (
                'android',
                'ios',
                'windows',
                'macos',
                'linux',
                'other'
            )
        )
);

CREATE INDEX idx_devices_user
ON public.devices(user_id);

CREATE INDEX idx_devices_school
ON public.devices(school_id);

-- =========================================================
-- 7. SESSIONS DES APPAREILS
-- =========================================================

CREATE TABLE public.device_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    school_id UUID NOT NULL,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    device_id UUID NOT NULL,

    status public.device_session_status
        NOT NULL DEFAULT 'active',

    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    ended_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY (device_id, school_id, user_id)
        REFERENCES public.devices(id, school_id, user_id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_device_sessions_user
ON public.device_sessions(user_id);

CREATE INDEX idx_device_sessions_device
ON public.device_sessions(device_id);

-- =========================================================
-- 8. FONCTIONS DE VERIFICATION DES AUTORISATIONS
-- =========================================================

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.platform_admins
        WHERE user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_active_school_member(
    target_school_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.school_memberships
        WHERE school_id = target_school_id
          AND user_id = auth.uid()
          AND status = 'active'
    );
$$;

CREATE OR REPLACE FUNCTION public.has_school_role(
    target_school_id UUID,
    allowed_roles public.school_role[]
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.school_memberships
        WHERE school_id = target_school_id
          AND user_id = auth.uid()
          AND status = 'active'
          AND role = ANY(allowed_roles)
    );
$$;

CREATE OR REPLACE FUNCTION public.shares_school_with(
    other_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.school_memberships mine
        INNER JOIN public.school_memberships theirs
            ON mine.school_id = theirs.school_id
        WHERE mine.user_id = auth.uid()
          AND mine.status = 'active'
          AND theirs.user_id = other_user_id
          AND theirs.status = 'active'
    );
$$;

GRANT EXECUTE ON FUNCTION
public.is_platform_admin()
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.is_active_school_member(UUID)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.has_school_role(UUID, public.school_role[])
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.shares_school_with(UUID)
TO authenticated;

-- =========================================================
-- 9. ACTIVATION DE LA SECURITE RLS
-- =========================================================

ALTER TABLE public.profiles
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.schools
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.platform_admins
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.school_memberships
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.devices
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.device_sessions
ENABLE ROW LEVEL SECURITY;

-- =========================================================
-- 10. POLITIQUES DES PROFILS
-- =========================================================

CREATE POLICY profiles_select_policy
ON public.profiles
FOR SELECT
TO authenticated
USING (
    id = auth.uid()
    OR public.shares_school_with(id)
    OR public.is_platform_admin()
);

CREATE POLICY profiles_update_policy
ON public.profiles
FOR UPDATE
TO authenticated
USING (
    id = auth.uid()
)
WITH CHECK (
    id = auth.uid()
);

-- =========================================================
-- 11. POLITIQUES DES ECOLES
-- =========================================================

CREATE POLICY schools_select_policy
ON public.schools
FOR SELECT
TO authenticated
USING (
    public.is_platform_admin()
    OR public.is_active_school_member(id)
);

CREATE POLICY schools_insert_policy
ON public.schools
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_platform_admin()
);

CREATE POLICY schools_update_policy
ON public.schools
FOR UPDATE
TO authenticated
USING (
    public.is_platform_admin()
    OR public.has_school_role(
        id,
        ARRAY['school_admin']::public.school_role[]
    )
)
WITH CHECK (
    public.is_platform_admin()
    OR public.has_school_role(
        id,
        ARRAY['school_admin']::public.school_role[]
    )
);

-- =========================================================
-- 12. POLITIQUES DES SUPER ADMINISTRATEURS
-- =========================================================

CREATE POLICY platform_admins_select_policy
ON public.platform_admins
FOR SELECT
TO authenticated
USING (
    user_id = auth.uid()
);

-- Aucune insertion ou suppression directe
-- depuis l'application.

-- =========================================================
-- 13. POLITIQUES DES MEMBRES DES ECOLES
-- =========================================================

CREATE POLICY memberships_select_policy
ON public.school_memberships
FOR SELECT
TO authenticated
USING (
    public.is_platform_admin()
    OR public.is_active_school_member(school_id)
);

CREATE POLICY memberships_insert_policy
ON public.school_memberships
FOR INSERT
TO authenticated
WITH CHECK (
    user_id <> auth.uid()
    AND (
        (
            public.has_school_role(
                school_id,
                ARRAY['school_admin']::public.school_role[]
            )
            AND role IN (
                'school_admin',
                'secretary',
                'cashier'
            )
        )
        OR
        (
            public.has_school_role(
                school_id,
                ARRAY['secretary']::public.school_role[]
            )
            AND role IN (
                'secretary',
                'cashier'
            )
        )
    )
);

-- =========================================================
-- 14. POLITIQUES DES APPAREILS
-- =========================================================

CREATE POLICY devices_select_policy
ON public.devices
FOR SELECT
TO authenticated
USING (
    user_id = auth.uid()
    OR public.has_school_role(
        school_id,
        ARRAY['school_admin', 'secretary']::public.school_role[]
    )
    OR public.is_platform_admin()
);

CREATE POLICY devices_insert_policy
ON public.devices
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND status = 'active'
    AND public.is_active_school_member(school_id)
);

-- =========================================================
-- 15. POLITIQUES DES SESSIONS
-- =========================================================

CREATE POLICY device_sessions_select_policy
ON public.device_sessions
FOR SELECT
TO authenticated
USING (
    user_id = auth.uid()
    OR public.has_school_role(
        school_id,
        ARRAY['school_admin', 'secretary']::public.school_role[]
    )
    OR public.is_platform_admin()
);

CREATE POLICY device_sessions_insert_policy
ON public.device_sessions
FOR INSERT
TO authenticated
WITH CHECK (
    user_id = auth.uid()
    AND status = 'active'
    AND public.is_active_school_member(school_id)
    AND EXISTS (
        SELECT 1
        FROM public.devices d
        WHERE d.id = device_id
          AND d.school_id = school_id
          AND d.user_id = auth.uid()
          AND d.status = 'active'
    )
);

CREATE POLICY device_sessions_update_policy
ON public.device_sessions
FOR UPDATE
TO authenticated
USING (
    user_id = auth.uid()
    AND status = 'active'
)
WITH CHECK (
    user_id = auth.uid()
);

-- =========================================================
-- FIN DE LA MIGRATION 001
-- SCHOOL MANAGER PRO
-- =========================================================
