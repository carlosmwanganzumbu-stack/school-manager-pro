
import { supabase, isSupabaseConfigured } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

const elements = {
    welcome: document.getElementById('welcomeMessage'),
    schoolName: document.getElementById('schoolName'),
    userRole: document.getElementById('userRole'),
    schoolYear: document.getElementById('schoolYear'),
    accountStatus: document.getElementById('accountStatus'),
    message: document.getElementById('schoolMessage')
};

const roleLabels = {
    school_admin: 'Administrateur scolaire',
    secretary: 'Secrétaire',
    cashier: 'Caissier'
};

let currentAccess = null;

function showError(message) {
    elements.message.textContent = message;
}

function redirectToLogin() {
    window.location.replace('index.html');
}

async function loadSchoolInformation(schoolId) {
    const { data: school, error: schoolError } = await supabase
        .from('schools')
        .select('id, name, code, status')
        .eq('id', schoolId)
        .single();

    if (schoolError) throw schoolError;

    if (!school || school.status !== 'active') {
        throw new Error(
            'Cet établissement est suspendu ou indisponible.'
        );
    }

    elements.schoolName.textContent = school.name;
    elements.accountStatus.textContent = 'Actif';

    const { data: years, error: yearError } = await supabase
        .from('school_years')
        .select('label, status, start_date')
        .eq('school_id', schoolId)
        .order('start_date', { ascending: false });

    if (yearError) throw yearError;

    const activeYear = (years || []).find(year =>
        String(year.status).toLowerCase() === 'active'
    );

    elements.schoolYear.textContent =
        activeYear?.label || 'Non définie';

    return school;
}

async function initializeSchoolDashboard() {
    if (!isSupabaseConfigured || !supabase) {
        redirectToLogin();
        return;
    }

    try {
        const session = await getCurrentSession();

        if (!session?.user) {
            redirectToLogin();
            return;
        }

        const access = await getUserAccess(session.user);

        const allowedRoles = [
            'school_admin',
            'secretary',
            'cashier'
        ];

        if (!allowedRoles.includes(access.role)) {
            if (access.role === 'platform_admin') {
                window.location.replace('dashboard.html');
                return;
            }

            throw new Error('Votre rôle ne permet pas cet accès.');
        }

        if (!access.schoolId) {
            throw new Error('Aucun établissement associé à ce compte.');
        }

        currentAccess = access;

        renderSidebar({
            role: access.role,
            email: session.user.email
        });

        initializeSidebar();

        elements.userRole.textContent =
            roleLabels[access.role];

        elements.welcome.textContent =
            `Bienvenue dans votre espace, ${session.user.email}.`;

        await loadSchoolInformation(access.schoolId);

    } catch (error) {
        console.error(
            'Erreur du tableau de bord scolaire :',
            error
        );

        showError(
            error.message ||
            'Impossible de charger votre espace scolaire.'
        );

        if (
            error.message?.includes('session') ||
            error.message?.includes('autorisation')
        ) {
            window.setTimeout(redirectToLogin, 2500);
        }
    }
}

initializeSchoolDashboard();
