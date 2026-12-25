
import {
    supabase,
    isSupabaseConfigured
} from '../config/supabase.js';

function requireSupabase() {
    if (!isSupabaseConfigured || !supabase) {
        throw new Error(
            'La connexion Supabase n’est pas configurée. Vérifiez js/config/supabase.js.'
        );
    }
}

export async function signIn(email, password) {
    requireSupabase();

    const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
    });

    if (error) {
        throw error;
    }

    try {
        const access = await getUserAccess(data.user);

        return {
            user: data.user,
            access
        };
    } catch (error) {
        await supabase.auth.signOut();
        throw error;
    }
}

export async function getUserAccess(user = null) {
    requireSupabase();

    if (!user) {
        const { data, error } = await supabase.auth.getUser();

        if (error || !data.user) {
            throw new Error('Votre session a expiré. Reconnectez-vous.');
        }

        user = data.user;
    }

    // Vérification du super administrateur
    const { data: isPlatformAdmin, error: adminError } =
        await supabase.rpc('is_platform_admin');

    if (adminError) {
        throw new Error(
            'Impossible de vérifier les autorisations du compte.'
        );
    }

    if (isPlatformAdmin === true) {
        return {
            role: 'platform_admin',
            schoolId: null,
            email: user.email
        };
    }

    // Récupération des établissements auxquels le compte appartient
    const { data: memberships, error: membershipError } =
        await supabase
            .from('school_memberships')
            .select('*')
            .eq('user_id', user.id);

    if (membershipError) {
        throw new Error(
            'Impossible de récupérer les autorisations scolaires.'
        );
    }

    const activeMemberships = (memberships || []).filter(item =>
        item.status === 'active'
    );

    if (activeMemberships.length === 0) {
        throw new Error(
            'Aucun établissement actif n’est associé à ce compte. Contactez votre administrateur.'
        );
    }

    if (activeMemberships.length > 1) {
        throw new Error(
            'Ce compte appartient à plusieurs établissements. La sélection de l’établissement sera nécessaire avant de continuer.'
        );
    }

    const membership = activeMemberships[0];

    const allowedRoles = [
        'school_admin',
        'secretary',
        'cashier'
    ];

    if (!allowedRoles.includes(membership.role)) {
        throw new Error('Le rôle associé à ce compte n’est pas reconnu.');
    }

    if (!membership.school_id) {
        throw new Error('Aucun établissement valide n’est associé à ce compte.');
    }

    return {
        role: membership.role,
        schoolId: membership.school_id,
        email: user.email
    };
}

export async function getCurrentSession() {
    requireSupabase();

    const { data, error } = await supabase.auth.getSession();

    if (error) {
        throw error;
    }

    return data.session;
}

export async function signOut() {
    requireSupabase();

    const { error } = await supabase.auth.signOut();

    if (error) {
        throw error;
    }

    window.location.replace('index.html');
}

export async function resetPassword(email) {
    requireSupabase();

    if (!email || !email.includes('@')) {
        throw new Error('Saisissez une adresse e-mail valide.');
    }

    const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
            redirectTo: window.location.origin +
                window.location.pathname
        }
    );

    if (error) {
        throw error;
    }

    return true;
}
