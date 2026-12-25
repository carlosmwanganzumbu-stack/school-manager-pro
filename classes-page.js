
import { supabase, isSupabaseConfigured } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

/* =========================================
   ELEMENTS HTML
========================================= */

const elements = {
    form: document.getElementById('classForm'),
    name: document.getElementById('className'),
    code: document.getElementById('classCode'),
    level: document.getElementById('classLevel'),
    section: document.getElementById('classSection'),
    capacity: document.getElementById('classCapacity'),

    search: document.getElementById('classSearch'),
    filter: document.getElementById('classStatusFilter'),

    table: document.getElementById('classesTableBody'),

    total: document.getElementById('totalClasses'),
    active: document.getElementById('activeClasses'),

    saveButton: document.getElementById('saveClassBtn'),
    formCard: document.getElementById('classFormCard'),
    toastContainer: document.getElementById('toastContainer')
};

let currentUser = null;
let currentAccess = null;
let classes = [];

/* =========================================
   UTILITAIRES
========================================= */

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function showToast(message, type = 'success') {
    const toast = document.createElement('div');

    toast.className = `toast ${type}`;
    toast.textContent = message;

    elements.toastContainer.appendChild(toast);

    window.setTimeout(() => {
        toast.remove();
    }, 4000);
}

function showTableMessage(message) {
    elements.table.innerHTML = `
        <tr>
            <td colspan="7" class="empty-state">
                ${escapeHTML(message)}
            </td>
        </tr>
    `;
}

function redirectToLogin() {
    window.location.replace('index.html');
}

/* =========================================
   PERMISSIONS
========================================= */

function configurePermissions() {
    if (currentAccess.role !== 'school_admin') {
        elements.formCard.hidden = true;
    }
}

/* =========================================
   CHARGEMENT DES CLASSES
========================================= */

async function loadClasses() {
    showTableMessage('Chargement des classes...');

    const { data, error } = await supabase
        .from('classes')
        .select(`
            id,
            school_id,
            class_code,
            name,
            level,
            section,
            capacity,
            is_active,
            created_at
        `)
        .eq('school_id', currentAccess.schoolId)
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Erreur chargement classes :', error);
        showTableMessage('Impossible de charger les classes.');
        showToast(error.message, 'error');
        return;
    }

    classes = data || [];

    updateStatistics();
    renderClasses();
}

/* =========================================
   STATISTIQUES
========================================= */

function updateStatistics() {
    const activeClasses = classes.filter(item => item.is_active === true);

    elements.total.textContent = classes.length;
    elements.active.textContent = activeClasses.length;
}

/* =========================================
   AFFICHAGE
========================================= */

function renderClasses() {
    const search = elements.search.value.trim().toLowerCase();
    const filter = elements.filter.value;

    const filtered = classes.filter(item => {
        const matchesSearch =
            String(item.name || '').toLowerCase().includes(search) ||
            String(item.class_code || '').toLowerCase().includes(search) ||
            String(item.level || '').toLowerCase().includes(search) ||
            String(item.section || '').toLowerCase().includes(search);

        const matchesStatus =
            filter === 'all' ||
            (filter === 'active' && item.is_active === true) ||
            (filter === 'inactive' && item.is_active === false);

        return matchesSearch && matchesStatus;
    });

    if (!filtered.length) {
        showTableMessage('Aucune classe trouvée.');
        return;
    }

    elements.table.innerHTML = filtered.map(item => {
        const active = item.is_active === true;

        const status = active
            ? '<span class="status-badge status-active">Active</span>'
            : '<span class="status-badge status-inactive">Inactive</span>';

        const action = currentAccess.role === 'school_admin'
            ? `
                <button
                    type="button"
                    class="class-action ${active ? 'deactivate' : 'activate'}"
                    data-action="toggle"
                    data-id="${escapeHTML(item.id)}"
                >
                    ${active ? 'Désactiver' : 'Activer'}
                </button>
            `
            : '<span>Consultation</span>';

        return `
            <tr>
                <td>${escapeHTML(item.class_code)}</td>
                <td><strong>${escapeHTML(item.name)}</strong></td>
                <td>${escapeHTML(item.level)}</td>
                <td>${escapeHTML(item.section || '—')}</td>
                <td>${escapeHTML(item.capacity)}</td>
                <td>${status}</td>
                <td>${action}</td>
            </tr>
        `;
    }).join('');
}

/* =========================================
   CREATION D'UNE CLASSE
========================================= */

async function createClass(event) {
    event.preventDefault();

    if (currentAccess.role !== 'school_admin') {
        showToast('Vous ne pouvez pas créer une classe.', 'error');
        return;
    }

    const name = elements.name.value.trim();
    const code = elements.code.value.trim().toUpperCase();
    const level = elements.level.value;
    const section = elements.section.value.trim();
    const capacity = Number(elements.capacity.value);

    if (!name || !code || !level || !Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
        showToast('Vérifiez les informations saisies.', 'error');
        return;
    }

    elements.saveButton.disabled = true;
    elements.saveButton.textContent = 'Enregistrement...';

    try {
        const { data: existing, error: searchError } = await supabase
            .from('classes')
            .select('id')
            .eq('school_id', currentAccess.schoolId)
            .eq('class_code', code)
            .maybeSingle();

        if (searchError) throw searchError;

        if (existing) {
            throw new Error('Ce code de classe existe déjà.');
        }

        const { error } = await supabase
            .from('classes')
            .insert({
                school_id: currentAccess.schoolId,
                class_code: code,
                name,
                level,
                section: section || null,
                capacity,
                is_active: true
            });

        if (error) throw error;

        elements.form.reset();

        showToast('Classe enregistrée avec succès.');

        await loadClasses();

    } catch (error) {
        console.error('Erreur création classe :', error);
        showToast(error.message || 'Impossible de créer la classe.', 'error');

    } finally {
        elements.saveButton.disabled = false;
        elements.saveButton.textContent = 'Enregistrer la classe';
    }
}

/* =========================================
   ACTIVATION / DESACTIVATION
========================================= */

async function toggleClass(classId) {
    if (currentAccess.role !== 'school_admin') {
        showToast('Action non autorisée.', 'error');
        return;
    }

    const selectedClass = classes.find(item => item.id === classId);

    if (!selectedClass) {
        showToast('Classe introuvable.', 'error');
        return;
    }

    const newStatus = !selectedClass.is_active;

    const message = newStatus
        ? `Voulez-vous activer la classe ${selectedClass.name} ?`
        : `Voulez-vous désactiver la classe ${selectedClass.name} ?`;

    if (!window.confirm(message)) return;

    try {
        const { error } = await supabase
            .from('classes')
            .update({ is_active: newStatus })
            .eq('id', classId)
            .eq('school_id', currentAccess.schoolId);

        if (error) throw error;

        showToast(
            newStatus
                ? 'Classe activée avec succès.'
                : 'Classe désactivée avec succès.'
        );

        await loadClasses();

    } catch (error) {
        console.error('Erreur modification classe :', error);
        showToast(error.message || 'Impossible de modifier cette classe.', 'error');
    }
}

/* =========================================
   EVENEMENTS
========================================= */

function initializeEvents() {
    elements.form.addEventListener('submit', createClass);

    elements.search.addEventListener('input', renderClasses);

    elements.filter.addEventListener('change', renderClasses);

    elements.table.addEventListener('click', event => {
        const button = event.target.closest('[data-action="toggle"]');

        if (!button) return;

        toggleClass(button.dataset.id);
    });

    elements.code.addEventListener('input', () => {
        elements.code.value = elements.code.value.toUpperCase();
    });
}

/* =========================================
   INITIALISATION
========================================= */

async function initializeClassesPage() {
    if (!isSupabaseConfigured || !supabase) {
        showTableMessage('Configuration Supabase indisponible.');
        return;
    }

    try {
        const session = await getCurrentSession();

        if (!session?.user) {
            redirectToLogin();
            return;
        }

        currentUser = session.user;
        currentAccess = await getUserAccess(currentUser);

        const allowedRoles = [
            'school_admin',
            'secretary'
        ];

        if (!allowedRoles.includes(currentAccess.role)) {
            if (currentAccess.role === 'platform_admin') {
                window.location.replace('dashboard.html');
                return;
            }

            throw new Error('Vous ne disposez pas des autorisations nécessaires.');
        }

        if (!currentAccess.schoolId) {
            throw new Error('Aucun établissement associé à ce compte.');
        }

        renderSidebar({
            role: currentAccess.role,
            email: currentUser.email,
            currentPage: 'classes.html'
        });

        initializeSidebar();

        configurePermissions();
        initializeEvents();

        await loadClasses();

    } catch (error) {
        console.error('Initialisation classes :', error);

        showTableMessage(
            error.message || 'Impossible de charger le module des classes.'
        );
    }
}

initializeClassesPage();
