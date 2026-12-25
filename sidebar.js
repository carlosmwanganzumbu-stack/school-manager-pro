
import { signOut } from '../core/auth.js';

const LOGO_PATH = 'assets/app-icons/icon-512.png';

const menus = {
    platform_admin: {
        label: 'ESPACE SUPER ADMINISTRATEUR',
        links: [
            ['dashboard.html', '▦', 'Tableau de bord'],
            ['users.html', '♙', 'Administrateurs']
        ]
    },

    school_admin: {
        label: 'ESPACE ADMINISTRATEUR SCOLAIRE',
        links: [
            ['school-dashboard.html', '▦', 'Tableau de bord'],
            ['students.html', '♙', 'Étudiants'],
            ['school-years.html', '📅', 'Années scolaires'],
            ['classes.html', '🏫', 'Classes'],
            ['fees.html', '💰', 'Tarifs scolaires'],
            ['payments.html', '💳', 'Paiements'],
            ['cash.html', '▣', 'Caisse'],
            ['reports.html', '📊', 'Rapports'],
            ['school-users.html', '♟', 'Utilisateurs'],
            ['audit.html', '◷', 'Journal d’audit'],
            ['sync.html', '↻', 'Synchronisation'],
            ['settings.html', '⚙', 'Paramètres']
        ]
    },

    secretary: {
        label: 'ESPACE SECRÉTARIAT',
        links: [
            ['school-dashboard.html', '▦', 'Tableau de bord'],
            ['students.html', '♙', 'Étudiants'],
            ['school-years.html', '📅', 'Années scolaires'],
            ['classes.html', '🏫', 'Classes'],
            ['school-users.html', '♟', 'Utilisateurs'],
            ['reports.html', '📊', 'Rapports'],
            ['sync.html', '↻', 'Synchronisation']
        ]
    },

    cashier: {
        label: 'ESPACE CAISSIER',
        links: [
            ['school-dashboard.html', '▦', 'Tableau de bord'],
            ['students.html', '♙', 'Consulter les étudiants'],
            ['payments.html', '💳', 'Paiements'],
            ['cash.html', '▣', 'Ma caisse'],
            ['sync.html', '↻', 'Synchronisation']
        ]
    }
};

export function renderSidebar({
    role,
    email = '',
    currentPage = window.location.pathname.split('/').pop()
}) {
    const sidebar = document.getElementById('sidebar');

    if (!sidebar) {
        throw new Error('Élément sidebar introuvable.');
    }

    const menu = menus[role];

    if (!menu) {
        throw new Error('Rôle utilisateur non reconnu.');
    }

    const roleNames = {
        platform_admin: 'Super administrateur',
        school_admin: 'Administrateur scolaire',
        secretary: 'Secrétaire',
        cashier: 'Caissier'
    };

    const linksHTML = menu.links.map(([url, icon, label]) => {
        const active = url === currentPage ? 'active' : '';

        return `
            <a href="${url}" class="nav-link ${active}">
                <span>${icon}</span>
                ${label}
            </a>
        `;
    }).join('');

    const avatar = email
        ? email.charAt(0).toUpperCase()
        : 'U';

    sidebar.innerHTML = `
        <div class="brand">
            <div class="brand-logo">
                <img
                    src="${LOGO_PATH}"
                    alt="SCHOOL MANAGER PRO"
                    onerror="this.style.display='none'"
                >
            </div>

            <div>
                <strong>SCHOOL MANAGER</strong>
                <small>PRO MANAGEMENT</small>
            </div>
        </div>

        <div class="sidebar-label">${menu.label}</div>

        <nav class="navigation">
            ${linksHTML}
        </nav>

        <div class="sidebar-bottom">
            <div class="admin-profile">
                <div class="avatar">${avatar}</div>

                <div class="profile-text">
                    <strong>${roleNames[role]}</strong>
                    <small>${email}</small>
                </div>
            </div>

            <button class="logout-button" id="logoutBtn" type="button">
                ↪ Déconnexion
            </button>
        </div>
    `;

    document.getElementById('logoutBtn')
        .addEventListener('click', async event => {
            const button = event.currentTarget;

            if (!window.confirm('Voulez-vous vraiment vous déconnecter ?')) {
                return;
            }

            button.disabled = true;
            button.textContent = 'Déconnexion...';

            try {
                await signOut();
            } catch (error) {
                button.disabled = false;
                button.textContent = '↪ Déconnexion';
                alert(error.message || 'Erreur de déconnexion.');
            }
        });

    return sidebar;
}

export function initializeSidebar() {
    const sidebar = document.getElementById('sidebar');

    const menuButton =
        document.getElementById('menuBtn') ||
        document.getElementById('menuToggle');

    const overlay = document.getElementById('sidebarOverlay');

    if (!sidebar || !menuButton) return;

    function closeMenu() {
        sidebar.classList.remove('open');
        overlay?.classList.remove('visible');
    }

    menuButton.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        overlay?.classList.toggle('visible');
    });

    overlay?.addEventListener('click', closeMenu);

    sidebar.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', closeMenu);
    });
}
