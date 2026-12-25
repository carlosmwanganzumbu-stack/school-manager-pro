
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
    internetIndicator: document.getElementById('internetIndicator'),
    internetStatus: document.getElementById('internetStatus'),
    serverIndicator: document.getElementById('serverIndicator'),
    serverStatus: document.getElementById('serverStatus'),
    syncButton: document.getElementById('syncNowButton'),
    pendingCount: document.getElementById('pendingCount'),
    schoolName: document.getElementById('schoolName'),
    schoolCode: document.getElementById('schoolCode'),
    message: document.getElementById('syncMessage')
};

const state = {
    user: null,
    access: null,
    schoolId: null
};

function showMessage(message) {
    elements.message.textContent = message;
}

function setIndicator(indicator, status, online) {
    indicator.classList.remove('online', 'offline');
    indicator.classList.add(online ? 'online' : 'offline');
    status.textContent = online ? 'Connecté' : 'Non connecté';
}

function updateInternetStatus() {
    const online = navigator.onLine;

    setIndicator(
        elements.internetIndicator,
        elements.internetStatus,
        online
    );

    if (!online) {
        elements.serverIndicator.classList.remove('online');
        elements.serverIndicator.classList.add('offline');
        elements.serverStatus.textContent = 'Internet indisponible';
    }
}

async function checkSupabaseConnection() {
    if (!navigator.onLine) {
        elements.serverIndicator.classList.remove('online');
        elements.serverIndicator.classList.add('offline');
        elements.serverStatus.textContent = 'Hors ligne';

        showMessage('Aucune connexion Internet. Les données ne sont pas synchronisées.');
        return false;
    }

    try {
        const { error } = await supabase
            .from('schools')
            .select('id')
            .eq('id', state.schoolId)
            .limit(1);

        if (error) throw error;

        elements.serverIndicator.classList.remove('offline');
        elements.serverIndicator.classList.add('online');
        elements.serverStatus.textContent = 'Serveur accessible';

        showMessage('Connexion à Supabase vérifiée avec succès.');

        return true;

    } catch (error) {
        console.error('Erreur Supabase :', error);

        elements.serverIndicator.classList.remove('online');
        elements.serverIndicator.classList.add('offline');
        elements.serverStatus.textContent = 'Serveur inaccessible';

        showMessage(
            error.message || 'Impossible de contacter Supabase.'
        );

        return false;
    }
}

async function loadSchool() {
    const { data, error } = await supabase
        .from('schools')
        .select('name, code')
        .eq('id', state.schoolId)
        .single();

    if (error) throw error;

    elements.schoolName.textContent = data.name || 'Établissement';
    elements.schoolCode.textContent = `Code : ${data.code || 'Non défini'}`;
}

async function initialize() {
    try {
        if (!isSupabaseConfigured) {
            showMessage('Supabase n’est pas configuré.');
            return;
        }

        const session = await getCurrentSession();

        if (!session?.user) {
            window.location.href = 'login.html';
            return;
        }

        state.user = session.user;
        state.access = await getUserAccess(session.user);

        if (!state.access?.schoolId) {
            showMessage('Aucun établissement associé à ce compte.');
            return;
        }

        state.schoolId = state.access.schoolId;

        renderSidebar({
            role: state.access.role,
            email: session.user.email
        });

        initializeSidebar();

        await loadSchool();

        updateInternetStatus();

        await checkSupabaseConnection();

        elements.pendingCount.textContent = '0 opération';

        elements.syncButton.addEventListener('click', async () => {
            elements.syncButton.disabled = true;
            elements.syncButton.textContent = 'Vérification...';

            await checkSupabaseConnection();

            elements.syncButton.disabled = false;
            elements.syncButton.textContent = 'Vérifier la connexion';
        });

        window.addEventListener('online', async () => {
            updateInternetStatus();
            await checkSupabaseConnection();
        });

        window.addEventListener('offline', updateInternetStatus);

    } catch (error) {
        console.error('Erreur synchronisation :', error);
        showMessage(
            error.message || 'Erreur lors du chargement de la page.'
        );
    }
}

initialize();
