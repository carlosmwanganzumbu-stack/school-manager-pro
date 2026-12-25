
import { supabase } from '../config/supabase.js';

import {
    getCurrentSession,
    getUserAccess
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

const elements = {
    form: document.getElementById('schoolUserForm'),
    fullName: document.getElementById('userFullName'),
    email: document.getElementById('userEmail'),
    password: document.getElementById('userPassword'),
    phone: document.getElementById('userPhone'),
    role: document.getElementById('userRole'),
    createButton: document.getElementById('createSchoolUserBtn'),

    totalUsers: document.getElementById('totalUsers'),
    adminUsers: document.getElementById('adminUsers'),
    secretaryUsers: document.getElementById('secretaryUsers'),
    cashierUsers: document.getElementById('cashierUsers'),

    search: document.getElementById('userSearch'),
    roleFilter: document.getElementById('userRoleFilter'),
    statusFilter: document.getElementById('userStatusFilter'),

    tableBody: document.getElementById('schoolUsersTableBody')
};

let currentUser = null;
let currentAccess = null;
let schoolUsers = [];
let profiles = {};

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function showError(message) {
    console.error('[SCHOOL MANAGER PRO]', message);
    alert(message);
}

function showSuccess(message) {
    alert(message);
}

// ==========================================
// INITIALISATION
// ==========================================

async function initializePage() {
    try {
        const session = await getCurrentSession();

        if (!session?.user) {
            throw new Error('Session introuvable. Reconnectez-vous.');
        }

        currentUser = session.user;
        currentAccess = await getUserAccess(currentUser);

        if (!['school_admin', 'secretary'].includes(currentAccess.role)) {
            throw new Error('Accès réservé à l’administration scolaire.');
        }

        if (!currentAccess.schoolId) {
            throw new Error('Identifiant de l’établissement introuvable.');
        }

        renderSidebar({
            role: currentAccess.role,
            email: currentUser.email,
            currentPage: 'school-users.html'
        });

        initializeSidebar();

        if (currentAccess.role === 'secretary' && elements.form) {
            elements.form.style.display = 'none';
        }

        attachEvents();
        await loadSchoolUsers();

    } catch (error) {
        showError(error.message || 'Erreur d’initialisation.');
    }
}

// ==========================================
// CHARGEMENT DES UTILISATEURS ET PROFILS
// ==========================================

async function loadSchoolUsers() {
    const { data, error } = await supabase
        .from('school_memberships')
        .select('user_id, role, status, created_at')
        .eq('school_id', currentAccess.schoolId)
        .order('created_at', { ascending: false });

    if (error) {
        throw new Error('Erreur de chargement : ' + error.message);
    }

    schoolUsers = data || [];
    profiles = {};

    const userIds = [
        ...new Set(schoolUsers.map(user => user.user_id).filter(Boolean))
    ];

    if (userIds.length > 0) {
        const { data: profileData, error: profileError } = await supabase
            .from('profiles')
            .select('id, full_name, phone')
            .in('id', userIds);

        if (profileError) {
            throw new Error(
                'Impossible de charger les profils : ' +
                profileError.message
            );
        }

        (profileData || []).forEach(profile => {
            profiles[profile.id] = profile;
        });
    }

    updateStatistics();
    renderUsers();
}

// ==========================================
// STATISTIQUES
// ==========================================

function updateStatistics() {
    const active = schoolUsers.filter(user => user.status === 'active');

    if (elements.totalUsers) {
        elements.totalUsers.textContent = schoolUsers.length;
    }

    if (elements.adminUsers) {
        elements.adminUsers.textContent =
            active.filter(user => user.role === 'school_admin').length;
    }

    if (elements.secretaryUsers) {
        elements.secretaryUsers.textContent =
            active.filter(user => user.role === 'secretary').length;
    }

    if (elements.cashierUsers) {
        elements.cashierUsers.textContent =
            active.filter(user => user.role === 'cashier').length;
    }
}

// ==========================================
// ROLES
// ==========================================

function getRoleLabel(role) {
    const labels = {
        school_admin: 'Administrateur scolaire',
        secretary: 'Secrétaire',
        cashier: 'Caissier'
    };

    return labels[role] || role;
}

// ==========================================
// AFFICHAGE DES UTILISATEURS
// ==========================================

function renderUsers() {
    if (!elements.tableBody) return;

    const search = elements.search?.value.trim().toLowerCase() || '';
    const roleFilter = elements.roleFilter?.value || '';
    const statusFilter = elements.statusFilter?.value || '';

    const filteredUsers = schoolUsers.filter(user => {
        const profile = profiles[user.user_id] || {};

        const name = String(profile.full_name || '').toLowerCase();
        const phone = String(profile.phone || '').toLowerCase();
        const id = String(user.user_id || '').toLowerCase();

        return (
            (!search ||
                name.includes(search) ||
                phone.includes(search) ||
                id.includes(search)
            ) &&
            (!roleFilter || user.role === roleFilter) &&
            (!statusFilter || user.status === statusFilter)
        );
    });

    if (filteredUsers.length === 0) {
        elements.tableBody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-state">
                    Aucun utilisateur trouvé.
                </td>
            </tr>
        `;
        return;
    }

    elements.tableBody.innerHTML = filteredUsers.map(user => {
        const profile = profiles[user.user_id] || {};

        const name = profile.full_name || 'Nom non renseigné';
        const phone = profile.phone || 'Téléphone non renseigné';

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(name)}</strong>
                    <br>
                    <small>${escapeHTML(phone)}</small>
                </td>

                <td>${escapeHTML(getRoleLabel(user.role))}</td>

                <td>
                    <span class="status-badge ${
                        user.status === 'active' ? 'active' : 'inactive'
                    }">
                        ${user.status === 'active' ? 'Actif' : 'Suspendu'}
                    </span>
                </td>

                <td>
                    ${user.created_at
                        ? escapeHTML(
                            new Date(user.created_at).toLocaleDateString('fr-FR')
                        )
                        : '—'}
                </td>
            </tr>
        `;
    }).join('');
}

// ==========================================
// CREATION D'UN UTILISATEUR
// ==========================================

async function createSchoolUser(event) {
    event.preventDefault();

    if (currentAccess?.role !== 'school_admin') {
        showError('Seul l’administrateur scolaire peut créer des utilisateurs.');
        return;
    }

    const fullName = elements.fullName?.value.trim();
    const email = elements.email?.value.trim();
    const password = elements.password?.value;
    const phone = elements.phone?.value.trim();
    const role = elements.role?.value;

    if (!fullName || !email || !password || !role) {
        showError('Veuillez remplir les champs obligatoires.');
        return;
    }

    if (password.length < 8) {
        showError('Le mot de passe doit contenir au moins 8 caractères.');
        return;
    }

    if (!['secretary', 'cashier'].includes(role)) {
        showError('Rôle invalide.');
        return;
    }

    try {
        elements.createButton.disabled = true;
        elements.createButton.textContent = 'Création en cours...';

        const { data: sessionData, error: sessionError } =
            await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!sessionData.session) {
            throw new Error('Votre session a expiré.');
        }

        const { data, error } = await supabase.functions.invoke(
            'create-school-user',
            {
                body: {
                    school_id: currentAccess.schoolId,
                    full_name: fullName,
                    email,
                    password,
                    phone,
                    role
                }
            }
        );

        if (error) throw error;

        if (!data?.success) {
            throw new Error(data?.error || 'La création a échoué.');
        }

        showSuccess('Utilisateur créé avec succès !');

        elements.form.reset();
        await loadSchoolUsers();

    } catch (error) {
        showError('Erreur de création : ' + error.message);

    } finally {
        elements.createButton.disabled = false;
        elements.createButton.textContent = 'Créer le compte';
    }
}

// ==========================================
// EVENEMENTS
// ==========================================

function attachEvents() {
    elements.form?.addEventListener('submit', createSchoolUser);
    elements.search?.addEventListener('input', renderUsers);
    elements.roleFilter?.addEventListener('change', renderUsers);
    elements.statusFilter?.addEventListener('change', renderUsers);
}

document.addEventListener('DOMContentLoaded', initializePage);
