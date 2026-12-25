
import { supabase } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess,
    signOut
} from '../core/auth.js';

// ==========================================
// ELEMENTS HTML
// ==========================================

const elements = {
    form: document.getElementById('adminForm'),
    school: document.getElementById('schoolId'),
    email: document.getElementById('adminEmail'),
    password: document.getElementById('adminPassword'),
    createButton: document.getElementById('createAdminBtn'),
    resetButton: document.getElementById('resetFormBtn'),
    table: document.getElementById('adminsTableBody'),
    search: document.getElementById('adminSearch'),
    filter: document.getElementById('schoolFilter'),
    total: document.getElementById('totalAdmins'),
    active: document.getElementById('activeAdmins'),
    suspended: document.getElementById('suspendedAdmins'),
    toast: document.getElementById('toastContainer'),
    logout: document.getElementById('logoutBtn'),
    menu: document.getElementById('menuToggle'),
    sidebar: document.getElementById('sidebar')
};

let schools = [];
let administrators = [];

// ==========================================
// NOTIFICATIONS
// ==========================================

function showToast(message, type) {
    const toast = document.createElement('div');

    toast.className = 'toast';
    toast.textContent = message;

    if (type === 'error') {
        toast.style.background = '#b42318';
    }

    if (type === 'success') {
        toast.style.background = '#087443';
    }

    elements.toast.appendChild(toast);

    window.setTimeout(function () {
        toast.remove();
    }, 4500);
}

// ==========================================
// SECURISATION AFFICHAGE
// ==========================================

function escapeHTML(value) {
    return String(value || '').replace(/[&<>"']/g, function (character) {
        const entities = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };

        return entities[character];
    });
}

// ==========================================
// STATISTIQUES
// ==========================================

function updateStatistics() {
    elements.total.textContent = administrators.length;

    elements.active.textContent = administrators.filter(function (item) {
        return item.status === 'active';
    }).length;

    elements.suspended.textContent = administrators.filter(function (item) {
        return item.status === 'suspended';
    }).length;
}

// ==========================================
// CHARGEMENT DES ETABLISSEMENTS
// ==========================================

async function loadSchools() {
    elements.school.innerHTML =
        '<option value="">Chargement des établissements...</option>';

    elements.filter.innerHTML =
        '<option value="">Chargement...</option>';

    const result = await supabase
        .from('schools')
        .select('id, name, code, status')
        .order('name', { ascending: true });

    if (result.error) {
        console.error('Erreur établissements :', result.error);
        throw new Error(result.error.message);
    }

    schools = result.data || [];

    elements.school.innerHTML =
        '<option value="">Sélectionner un établissement</option>';

    elements.filter.innerHTML =
        '<option value="">Tous les établissements</option>';

    if (schools.length === 0) {
        elements.school.innerHTML =
            '<option value="">Aucun établissement enregistré</option>';

        elements.filter.innerHTML =
            '<option value="">Aucun établissement</option>';

        return;
    }

    schools.forEach(function (school) {
        const option = document.createElement('option');

        option.value = school.id;
        option.textContent = school.name +
            (school.status !== 'active' ? ' (inactif)' : '');

        option.disabled = school.status !== 'active';

        elements.school.appendChild(option);

        const filterOption = document.createElement('option');

        filterOption.value = school.id;
        filterOption.textContent = school.name;

        elements.filter.appendChild(filterOption);
    });

    console.log('Établissements chargés :', schools.length);
}

// ==========================================
// CHARGEMENT DES ADMINISTRATEURS
// ==========================================

async function loadAdministrators() {
    elements.table.innerHTML =
        '<tr><td colspan="4">Chargement des administrateurs...</td></tr>';

    const result = await supabase
        .from('school_memberships')
        .select('id, user_id, school_id, role, status')
        .eq('role', 'school_admin')
        .order('created_at', { ascending: false });

    if (result.error) {
        console.error('Erreur administrateurs :', result.error);
        throw new Error(result.error.message);
    }

    administrators = (result.data || []).map(function (item) {
        const school = schools.find(function (schoolItem) {
            return schoolItem.id === item.school_id;
        });

        return {
            id: item.id,
            user_id: item.user_id,
            school_id: item.school_id,
            role: item.role,
            status: item.status,
            school_name: school ? school.name : 'Établissement inconnu'
        };
    });

    updateStatistics();
    renderAdministrators();
}

// ==========================================
// AFFICHAGE DES ADMINISTRATEURS
// ==========================================

function renderAdministrators() {
    const search = elements.search.value.trim().toLowerCase();
    const schoolFilter = elements.filter.value;

    const filtered = administrators.filter(function (item) {
        const userId = String(item.user_id || '').toLowerCase();
        const schoolName = String(item.school_name || '').toLowerCase();

        const matchesSearch =
            userId.includes(search) || schoolName.includes(search);

        const matchesSchool =
            !schoolFilter || item.school_id === schoolFilter;

        return matchesSearch && matchesSchool;
    });

    if (filtered.length === 0) {
        elements.table.innerHTML =
            '<tr><td colspan="4" class="empty-state">' +
            'Aucun administrateur trouvé.</td></tr>';

        return;
    }

    elements.table.innerHTML = filtered.map(function (item) {
        const active = item.status === 'active';

        const statusClass = active
            ? 'status-active'
            : 'status-suspended';

        const statusLabel = active ? 'Actif' : 'Suspendu';

        return '<tr>' +
            '<td title="' + escapeHTML(item.user_id) + '">' +
            escapeHTML(String(item.user_id).slice(0, 8)) + '…</td>' +
            '<td>' + escapeHTML(item.school_name) + '</td>' +
            '<td>Administrateur</td>' +
            '<td><span class="status-badge ' + statusClass + '">' +
            statusLabel + '</span></td>' +
            '</tr>';
    }).join('');
}

// ==========================================
// CREATION D'UN ADMINISTRATEUR
// ==========================================

async function createAdministrator(event) {
    event.preventDefault();

    const schoolId = elements.school.value;
    const email = elements.email.value.trim().toLowerCase();
    const password = elements.password.value;

    if (!schoolId || !email || password.length < 8) {
        showToast('Vérifiez les informations du formulaire.', 'error');
        return;
    }

    const selectedSchool = schools.find(function (school) {
        return school.id === schoolId;
    });

    if (!selectedSchool || selectedSchool.status !== 'active') {
        showToast('Choisissez un établissement actif.', 'error');
        return;
    }

    elements.createButton.disabled = true;
    elements.createButton.textContent = 'Création en cours...';

    try {
        const result = await supabase.functions.invoke(
            'create-school-admin',
            {
                body: {
                    school_id: schoolId,
                    email: email,
                    password: password
                }
            }
        );

        if (result.error) {
            throw new Error(result.error.message);
        }

        if (!result.data || !result.data.success) {
            throw new Error(
                result.data && result.data.error
                    ? result.data.error
                    : 'La création du compte a échoué.'
            );
        }

        elements.form.reset();

        showToast(
            'Administrateur créé avec succès pour ' +
            selectedSchool.name + '.',
            'success'
        );

        await loadAdministrators();

    } catch (error) {
        console.error('Création administrateur :', error);

        showToast(
            error.message || 'Une erreur est survenue.',
            'error'
        );

    } finally {
        elements.createButton.disabled = false;
        elements.createButton.textContent = 'Créer le compte';
    }
}

// ==========================================
// INITIALISATION
// ==========================================

async function initialize() {
    try {
        if (!supabase) {
            throw new Error('Supabase n’est pas configuré.');
        }

        const session = await getCurrentSession();

        if (!session || !session.user) {
            window.location.replace('index.html');
            return;
        }

        const access = await getUserAccess(session.user);

        if (access.role !== 'platform_admin') {
            window.location.replace('index.html');
            return;
        }

        await loadSchools();
        await loadAdministrators();

        console.log('Page administrateurs initialisée.');

    } catch (error) {
        console.error('Initialisation administrateurs :', error);

        elements.school.innerHTML =
            '<option value="">Erreur de chargement</option>';

        elements.table.innerHTML =
            '<tr><td colspan="4">' +
            escapeHTML(error.message) +
            '</td></tr>';

        showToast(
            error.message || 'Impossible de charger la page.',
            'error'
        );
    }
}

// ==========================================
// EVENEMENTS
// ==========================================

elements.form.addEventListener('submit', createAdministrator);

elements.search.addEventListener('input', renderAdministrators);

elements.filter.addEventListener('change', renderAdministrators);

elements.resetButton.addEventListener('click', function () {
    elements.form.reset();
});

elements.logout.addEventListener('click', async function () {
    try {
        await signOut();
    } catch (error) {
        showToast(error.message, 'error');
    }
});

elements.menu.addEventListener('click', function () {
    elements.sidebar.classList.toggle('active');
});

// ==========================================
// DEMARRAGE
// ==========================================

initialize();
