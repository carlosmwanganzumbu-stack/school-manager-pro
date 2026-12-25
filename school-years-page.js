
import { supabase } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

// ==========================================
// ÉLÉMENTS HTML
// ==========================================

const elements = {
    form: document.getElementById('schoolYearForm'),
    label: document.getElementById('yearLabel'),
    start: document.getElementById('yearStart'),
    end: document.getElementById('yearEnd'),
    saveButton: document.getElementById('saveYearBtn'),
    resetButton: document.getElementById('resetYearBtn'),
    search: document.getElementById('yearSearch'),
    table: document.getElementById('schoolYearsTableBody'),
    total: document.getElementById('totalYears'),
    active: document.getElementById('activeYear'),
    formCard: document.getElementById('yearFormCard'),
    toast: document.getElementById('toastContainer')
};

let currentAccess = null;
let currentUser = null;
let schoolYears = [];
let isSaving = false;

// ==========================================
// STATUTS
// ==========================================

const statusLabels = {
    planned: 'Programmée',
    active: 'Active',
    closed: 'Clôturée',
    archived: 'Archivée'
};

// ==========================================
// NOTIFICATIONS
// ==========================================

function showToast(message, type = 'success') {
    if (!elements.toast) {
        alert(message);
        return;
    }

    const toast = document.createElement('div');

    toast.className = `toast ${type}`;
    toast.textContent = message;

    elements.toast.appendChild(toast);

    setTimeout(() => toast.remove(), 4000);
}

// ==========================================
// PROTECTION HTML
// ==========================================

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => {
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
// FORMATTAGE DES DATES
// ==========================================

function formatDate(value) {
    if (!value) return '—';

    const date = new Date(`${value}T00:00:00`);

    if (Number.isNaN(date.getTime())) {
        return '—';
    }

    return date.toLocaleDateString('fr-FR');
}

// ==========================================
// CHARGEMENT DES ANNÉES
// ==========================================

async function loadSchoolYears() {
    elements.table.innerHTML = `
        <tr>
            <td colspan="5">Chargement des années scolaires...</td>
        </tr>
    `;

    const { data, error } = await supabase
        .from('school_years')
        .select(`
            id,
            school_id,
            label,
            start_date,
            end_date,
            status,
            created_at
        `)
        .eq('school_id', currentAccess.schoolId)
        .order('start_date', { ascending: false });

    if (error) throw error;

    schoolYears = data || [];

    renderStatistics();
    renderSchoolYears();
}

// ==========================================
// STATISTIQUES
// ==========================================

function renderStatistics() {
    const activeYear = schoolYears.find(
        year => year.status === 'active'
    );

    elements.total.textContent = schoolYears.length;

    elements.active.textContent = activeYear
        ? activeYear.label
        : 'Aucune';
}

// ==========================================
// AFFICHAGE DU TABLEAU
// ==========================================

function renderSchoolYears() {
    const search = elements.search.value
        .trim()
        .toLowerCase();

    const filtered = schoolYears.filter(year =>
        (year.label || '').toLowerCase().includes(search)
    );

    if (filtered.length === 0) {
        elements.table.innerHTML = `
            <tr>
                <td colspan="5">
                    Aucune année scolaire trouvée.
                </td>
            </tr>
        `;
        return;
    }

    elements.table.innerHTML = filtered.map(year => {
        const status = year.status;
        const label = statusLabels[status] || status;

        let badgeClass = 'status-inactive';

        if (status === 'active') {
            badgeClass = 'status-active';
        }

        let actions = '';

        if (status === 'planned' || status === 'closed') {
            actions += `
                <button
                    type="button"
                    class="year-action activate"
                    data-action="activate"
                    data-id="${escapeHTML(year.id)}"
                >
                    Activer
                </button>
            `;
        }

        if (status === 'active') {
            actions += `
                <button
                    type="button"
                    class="year-action deactivate"
                    data-action="close"
                    data-id="${escapeHTML(year.id)}"
                >
                    Clôturer
                </button>
            `;
        }

        if (status === 'closed') {
            actions += `
                <button
                    type="button"
                    class="year-action deactivate"
                    data-action="archive"
                    data-id="${escapeHTML(year.id)}"
                >
                    Archiver
                </button>
            `;
        }

        return `
            <tr>
                <td><strong>${escapeHTML(year.label)}</strong></td>

                <td>${formatDate(year.start_date)}</td>

                <td>${formatDate(year.end_date)}</td>

                <td>
                    <span class="status-badge ${badgeClass}">
                        ${escapeHTML(label)}
                    </span>
                </td>

                <td>${actions || '—'}</td>
            </tr>
        `;
    }).join('');
}

// ==========================================
// CRÉATION D'UNE ANNÉE
// ==========================================

async function createSchoolYear(event) {
    event.preventDefault();

    if (isSaving) return;

    const label = elements.label.value.trim();
    const startDate = elements.start.value;
    const endDate = elements.end.value;

    if (!label || !startDate || !endDate) {
        showToast(
            'Veuillez remplir tous les champs.',
            'error'
        );
        return;
    }

    if (endDate <= startDate) {
        showToast(
            'La date de fin doit être postérieure à la date de début.',
            'error'
        );
        return;
    }

    isSaving = true;
    elements.saveButton.disabled = true;
    elements.saveButton.textContent = 'Enregistrement...';

    try {
        // Vérifier si le nom existe déjà.
        const { data: existing, error: duplicateError } =
            await supabase
                .from('school_years')
                .select('id')
                .eq('school_id', currentAccess.schoolId)
                .ilike('label', label);

        if (duplicateError) throw duplicateError;

        if (existing && existing.length > 0) {
            showToast(
                'Cette année scolaire existe déjà.',
                'error'
            );
            return;
        }

        // Création avec le statut programmé.
        const { error } = await supabase
            .from('school_years')
            .insert({
                school_id: currentAccess.schoolId,
                label: label,
                start_date: startDate,
                end_date: endDate,
                status: 'planned',
                created_by: currentUser.id
            });

        if (error) throw error;

        showToast(
            'Année scolaire enregistrée avec succès !'
        );

        elements.form.reset();

        await loadSchoolYears();

    } catch (error) {
        console.error('Erreur création année :', error);

        showToast(
            error.message || 'Impossible de créer cette année.',
            'error'
        );

    } finally {
        isSaving = false;
        elements.saveButton.disabled = false;
        elements.saveButton.textContent = 'Enregistrer l’année';
    }
}

// ==========================================
// ACTIVATION D'UNE ANNÉE
// ==========================================

async function activateSchoolYear(year) {
    if (year.status === 'active') return;

    const confirmed = confirm(
        `Activer l'année scolaire ${year.label} ?\n\nL'année actuellement active sera clôturée.`
    );

    if (!confirmed) return;

    try {
        // Clôturer l'année actuellement active.
        const { error: closeError } = await supabase
            .from('school_years')
            .update({ status: 'closed' })
            .eq('school_id', currentAccess.schoolId)
            .eq('status', 'active');

        if (closeError) throw closeError;

        // Activer la nouvelle année.
        const { data, error } = await supabase
            .from('school_years')
            .update({ status: 'active' })
            .eq('school_id', currentAccess.schoolId)
            .eq('id', year.id)
            .select('id')
            .single();

        if (error) throw error;

        if (!data) {
            throw new Error(
                'L’année n’a pas pu être activée.'
            );
        }

        showToast(
            `${year.label} est maintenant active.`
        );

        await loadSchoolYears();

    } catch (error) {
        console.error('Erreur activation :', error);

        showToast(
            error.message || 'Impossible d’activer cette année.',
            'error'
        );

        await loadSchoolYears();
    }
}

// ==========================================
// CLÔTURE D'UNE ANNÉE
// ==========================================

async function closeSchoolYear(year) {
    const confirmed = confirm(
        `Voulez-vous clôturer l'année ${year.label} ?`
    );

    if (!confirmed) return;

    try {
        const { error } = await supabase
            .from('school_years')
            .update({ status: 'closed' })
            .eq('school_id', currentAccess.schoolId)
            .eq('id', year.id)
            .eq('status', 'active');

        if (error) throw error;

        showToast('Année scolaire clôturée.');

        await loadSchoolYears();

    } catch (error) {
        console.error('Erreur clôture :', error);

        showToast(
            error.message || 'Impossible de clôturer cette année.',
            'error'
        );
    }
}

// ==========================================
// ARCHIVAGE
// ==========================================

async function archiveSchoolYear(year) {
    const confirmed = confirm(
        `Archiver définitivement l'année ${year.label} ?`
    );

    if (!confirmed) return;

    try {
        const { error } = await supabase
            .from('school_years')
            .update({ status: 'archived' })
            .eq('school_id', currentAccess.schoolId)
            .eq('id', year.id)
            .eq('status', 'closed');

        if (error) throw error;

        showToast('Année scolaire archivée.');

        await loadSchoolYears();

    } catch (error) {
        console.error('Erreur archivage :', error);

        showToast(
            error.message || 'Impossible d’archiver cette année.',
            'error'
        );
    }
}

// ==========================================
// ACTIONS DU TABLEAU
// ==========================================

elements.table.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');

    if (!button) return;

    const action = button.dataset.action;
    const id = button.dataset.id;

    const year = schoolYears.find(item => item.id === id);

    if (!year) {
        showToast('Année scolaire introuvable.', 'error');
        return;
    }

    button.disabled = true;

    try {
        if (action === 'activate') {
            await activateSchoolYear(year);
        }

        if (action === 'close') {
            await closeSchoolYear(year);
        }

        if (action === 'archive') {
            await archiveSchoolYear(year);
        }

    } finally {
        button.disabled = false;
    }
});

// ==========================================
// INITIALISATION
// ==========================================

async function initialize() {
    try {
        if (!supabase) {
            throw new Error('Supabase n’est pas configuré.');
        }

        const session = await getCurrentSession();

        if (!session?.user) {
            window.location.replace('index.html');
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

            window.location.replace('school-dashboard.html');
            return;
        }

        if (!currentAccess.schoolId) {
            throw new Error(
                'Aucun établissement associé à ce compte.'
            );
        }

        renderSidebar({
            role: currentAccess.role,
            email: currentUser.email,
            currentPage: 'school-years.html'
        });

        initializeSidebar();

        await loadSchoolYears();

    } catch (error) {
        console.error(
            'Erreur module années scolaires :',
            error
        );

        showToast(
            error.message || 'Erreur de chargement.',
            'error'
        );

        elements.table.innerHTML = `
            <tr>
                <td colspan="5">
                    Impossible de charger les années scolaires.
                </td>
            </tr>
        `;
    }
}

// ==========================================
// ÉVÉNEMENTS
// ==========================================

elements.form.addEventListener(
    'submit',
    createSchoolYear
);

elements.search.addEventListener(
    'input',
    renderSchoolYears
);

elements.resetButton.addEventListener('click', () => {
    elements.form.reset();
});

// DÉMARRAGE
initialize();
