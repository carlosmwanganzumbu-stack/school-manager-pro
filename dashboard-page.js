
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
    total: document.getElementById('totalSchools'),
    active: document.getElementById('activeSchools'),
    suspended: document.getElementById('suspendedSchools'),
    archived: document.getElementById('archivedSchools'),
    table: document.getElementById('schoolsTableBody'),
    count: document.getElementById('schoolCount'),
    form: document.getElementById('createSchoolForm'),
    name: document.getElementById('schoolName'),
    code: document.getElementById('schoolCode'),
    timezone: document.getElementById('schoolTimezone'),
    createButton: document.getElementById('createSchoolBtn'),
    search: document.getElementById('schoolSearch'),
    refresh: document.getElementById('refreshBtn'),
    message: document.getElementById('pageMessage'),
    menu: document.getElementById('menuBtn'),
    sidebar: document.getElementById('sidebar'),
    overlay: document.getElementById('sidebarOverlay')
};

let currentUser = null;
let schools = [];
let isLoading = false;

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function showMessage(message, type = 'success') {
    elements.message.textContent = message;
    elements.message.className = `page-message visible ${type}`;

    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });
}

function hideMessage() {
    elements.message.textContent = '';
    elements.message.className = 'page-message';
}

function showToast(message) {
    const container = document.getElementById('toastContainer');

    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;

    container.appendChild(toast);

    window.setTimeout(() => toast.remove(), 3500);
}

function formatDate(dateValue) {
    if (!dateValue) return '—';

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return '—';

    return new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    }).format(date);
}

function updateStatistics() {
    elements.total.textContent = schools.length;

    elements.active.textContent =
        schools.filter(s => s.status === 'active').length;

    elements.suspended.textContent =
        schools.filter(s => s.status === 'suspended').length;

    elements.archived.textContent =
        schools.filter(s => s.status === 'archived').length;
}

function getStatusLabel(status) {
    const labels = {
        active: 'Actif',
        suspended: 'Suspendu',
        archived: 'Archivé'
    };

    return labels[status] || 'Inconnu';
}

function renderSchools(list = schools) {
    if (!list.length) {
        elements.table.innerHTML = `
            <tr>
                <td colspan="5" class="empty-cell">
                    Aucun établissement trouvé.
                </td>
            </tr>
        `;

        elements.count.textContent = '0 établissement';
        return;
    }

    elements.table.innerHTML = list.map(school => {
        const statusClass = {
            active: 'status-active',
            suspended: 'status-suspended',
            archived: 'status-archived'
        }[school.status] || 'status-archived';

        let action = '';

        if (school.status === 'active') {
            action = `
                <button class="action-button suspend"
                    data-action="suspend"
                    data-id="${escapeHTML(school.id)}">
                    Suspendre
                </button>
            `;
        } else if (school.status === 'suspended') {
            action = `
                <button class="action-button activate"
                    data-action="activate"
                    data-id="${escapeHTML(school.id)}">
                    Réactiver
                </button>
            `;
        } else {
            action = '<span>Non modifiable</span>';
        }

        return `
            <tr>
                <td>
                    <div class="school-name">
                        ${escapeHTML(school.name)}
                    </div>
                </td>

                <td>
                    <span class="school-code">
                        ${escapeHTML(school.code)}
                    </span>
                </td>

                <td>
                    <span class="status-pill ${statusClass}">
                        ${getStatusLabel(school.status)}
                    </span>
                </td>

                <td>${formatDate(school.created_at)}</td>

                <td>${action}</td>
            </tr>
        `;
    }).join('');

    elements.count.textContent =
        `${list.length} établissement${list.length > 1 ? 's' : ''}`;
}

async function loadSchools() {
    if (isLoading) return;

    isLoading = true;
    elements.refresh.disabled = true;

    elements.table.innerHTML = `
        <tr>
            <td colspan="5" class="empty-cell">
                Chargement des établissements...
            </td>
        </tr>
    `;

    try {
        const { data, error } = await supabase
            .from('schools')
            .select('id, name, code, status, timezone, created_at')
            .order('created_at', { ascending: false });

        if (error) throw error;

        schools = data || [];

        updateStatistics();
        applySearch();

    } catch (error) {
        console.error(error);

        elements.table.innerHTML = `
            <tr>
                <td colspan="5" class="empty-cell">
                    Impossible de charger les établissements.
                </td>
            </tr>
        `;

        showMessage(
            'Erreur de chargement : ' + error.message,
            'error'
        );

    } finally {
        isLoading = false;
        elements.refresh.disabled = false;
    }
}

function applySearch() {
    const query = elements.search.value.trim().toLowerCase();

    const filtered = schools.filter(school =>
        String(school.name).toLowerCase().includes(query) ||
        String(school.code).toLowerCase().includes(query) ||
        String(school.status).toLowerCase().includes(query)
    );

    renderSchools(filtered);
}

function generateSchoolCode(name) {
    const prefix = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 12);

    const suffix = Math.random()
        .toString(36)
        .substring(2, 7)
        .toUpperCase();

    return `${prefix || 'ECOLE'}-${suffix}`;
}

async function createSchool(event) {
    event.preventDefault();
    hideMessage();

    const name = elements.name.value.trim();
    const code = elements.code.value.trim().toUpperCase();
    const timezone = elements.timezone.value;

    if (name.length < 2) {
        showMessage('Le nom doit contenir au moins 2 caractères.', 'error');
        return;
    }

    if (!/^[A-Z0-9-]{3,30}$/.test(code)) {
        showMessage('Le code est invalide.', 'error');
        return;
    }

    if (schools.some(s => s.code.toUpperCase() === code)) {
        showMessage('Ce code existe déjà.', 'error');
        return;
    }

    elements.createButton.disabled = true;
    elements.createButton.textContent = 'Création en cours...';

    try {
        const { data, error } = await supabase
            .from('schools')
            .insert({
                name,
                code,
                timezone,
                created_by: currentUser.id
            })
            .select('id, name, code, status, timezone, created_at')
            .single();

        if (error) throw error;

        schools.unshift(data);

        updateStatistics();
        applySearch();

        elements.form.reset();
        elements.code.dataset.edited = '';
        elements.timezone.value = 'Africa/Kinshasa';

        showMessage(
            `L’établissement « ${data.name} » a été créé avec succès.`,
            'success'
        );

        showToast('Nouvel établissement enregistré.');

    } catch (error) {
        console.error(error);

        let message = error.message || 'Erreur inconnue.';

        if (error.code === '23505') {
            message = 'Ce code est déjà utilisé.';
        }

        showMessage('Impossible de créer : ' + message, 'error');

    } finally {
        elements.createButton.disabled = false;
        elements.createButton.textContent = '+ Créer l’établissement';
    }
}

async function changeSchoolStatus(schoolId, newStatus) {
    const school = schools.find(s => s.id === schoolId);

    if (!school) return;

    const action = newStatus === 'suspended'
        ? 'suspendre'
        : 'réactiver';

    if (!window.confirm(
        `Voulez-vous vraiment ${action} « ${school.name} » ?`
    )) return;

    const button = elements.table.querySelector(
        `button[data-id="${schoolId}"]`
    );

    if (button) {
        button.disabled = true;
        button.textContent = 'Patientez...';
    }

    try {
        const { data, error } = await supabase
            .from('schools')
            .update({
                status: newStatus,
                updated_at: new Date().toISOString()
            })
            .eq('id', schoolId)
            .select('id, name, code, status, timezone, created_at')
            .single();

        if (error) throw error;

        schools = schools.map(s =>
            s.id === schoolId ? data : s
        );

        updateStatistics();
        applySearch();

        showMessage(
            `L’établissement « ${data.name} » est maintenant ${getStatusLabel(newStatus).toLowerCase()}.`,
            'success'
        );

        showToast('Statut mis à jour.');

    } catch (error) {
        console.error(error);

        showMessage(
            'Impossible de modifier le statut : ' + error.message,
            'error'
        );

        await loadSchools();
    }
}

async function initializeDashboard() {
    if (!isSupabaseConfigured || !supabase) {
        window.location.replace('index.html');
        return;
    }

    try {
        const session = await getCurrentSession();

        if (!session?.user) {
            window.location.replace('index.html');
            return;
        }

        const access = await getUserAccess(session.user);

        if (access.role !== 'platform_admin') {
            showMessage(
                'Accès refusé : espace réservé au super administrateur.',
                'error'
            );

            await supabase.auth.signOut();
            window.location.replace('index.html');
            return;
        }

        currentUser = session.user;

        // Construction du menu central
        renderSidebar({
            role: access.role,
            email: currentUser.email
        });

        initializeSidebar();

        // Chargement des établissements
        await loadSchools();

    } catch (error) {
        console.error('Erreur initialisation:', error);

        showMessage(
            error.message || 'Impossible d’ouvrir le tableau de bord.',
            'error'
        );

        window.setTimeout(() => {
            window.location.replace('index.html');
        }, 2500);
    }
}

// Création d'établissement
elements.form.addEventListener('submit', createSchool);

// Recherche
elements.search.addEventListener('input', applySearch);

// Actualisation
elements.refresh.addEventListener('click', () => {
    hideMessage();
    loadSchools();
});

// Suspension et réactivation
elements.table.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');

    if (!button) return;

    const schoolId = button.dataset.id;

    if (button.dataset.action === 'suspend') {
        changeSchoolStatus(schoolId, 'suspended');
    }

    if (button.dataset.action === 'activate') {
        changeSchoolStatus(schoolId, 'active');
    }
});

// Génération automatique du code
elements.name.addEventListener('input', () => {
    if (!elements.code.dataset.edited) {
        elements.code.value = generateSchoolCode(elements.name.value);
    }
});

elements.code.addEventListener('input', () => {
    elements.code.dataset.edited = 'true';
    elements.code.value = elements.code.value.toUpperCase();
});

elements.name.addEventListener('change', () => {
    if (!elements.code.dataset.edited && elements.name.value.trim()) {
        elements.code.value = generateSchoolCode(elements.name.value);
    }
});

// Démarrage
initializeDashboard();
