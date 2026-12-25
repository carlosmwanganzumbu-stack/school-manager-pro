
import {
    signIn,
    getCurrentSession,
    getUserAccess,
    resetPassword
} from '../core/auth.js';

import {
    isSupabaseConfigured
} from '../config/supabase.js';

const form = document.getElementById('loginForm');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const loginButton = document.getElementById('loginButton');
const loginButtonText = document.getElementById('loginButtonText');
const message = document.getElementById('loginMessage');

const togglePassword = document.getElementById('togglePassword');
const forgotPassword = document.getElementById('forgotPassword');

function showMessage(text, type = 'error') {
    message.textContent = text;
    message.className = `message ${type}`;
}

function clearMessage() {
    message.textContent = '';
    message.className = 'message';
}

function setLoading(loading) {
    loginButton.disabled = loading;
    loginButtonText.textContent = loading
        ? 'Connexion en cours...'
        : 'Se connecter';
}

// Redirection selon le rôle
function goToDashboard(access) {
    if (!access || !access.role) {
        showMessage('Impossible de déterminer votre espace utilisateur.');
        return;
    }

    const destinations = {
        platform_admin: 'dashboard.html',
        school_admin: 'school-dashboard.html',
        secretary: 'reports.html',
        cashier: 'payments.html'
    };

    const destination = destinations[access.role];

    if (!destination) {
        showMessage('Votre rôle ne possède aucun espace autorisé.');
        return;
    }

    window.location.replace(destination);
}

// Vérifier la configuration Supabase
if (!isSupabaseConfigured) {
    showMessage(
        'Configuration Supabase manquante. Complétez le fichier js/config/supabase.js.'
    );
}

// Afficher ou masquer le mot de passe
togglePassword.addEventListener('click', () => {
    const hidden = passwordInput.type === 'password';

    passwordInput.type = hidden ? 'text' : 'password';
    togglePassword.textContent = hidden ? 'Masquer' : 'Afficher';

    togglePassword.setAttribute(
        'aria-label',
        hidden ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
    );
});

// Vérifier si une session existe déjà
async function checkExistingSession() {
    if (!isSupabaseConfigured) return;

    try {
        const session = await getCurrentSession();

        if (session?.user) {
            const access = await getUserAccess(session.user);
            goToDashboard(access);
        }
    } catch (error) {
        console.warn(
            'Session précédente non utilisable :',
            error.message
        );
    }
}

// Connexion
form.addEventListener('submit', async event => {
    event.preventDefault();
    clearMessage();

    if (!isSupabaseConfigured) {
        showMessage('Configurez Supabase avant de vous connecter.');
        return;
    }

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
        showMessage('Veuillez remplir tous les champs.');
        return;
    }

    setLoading(true);

    try {
        const result = await signIn(email, password);

        console.info('Rôle identifié :', result.access.role);

        showMessage(
            'Connexion réussie. Bienvenue !',
            'success'
        );

        window.setTimeout(() => {
            goToDashboard(result.access);
        }, 500);

    } catch (error) {
        console.error('Erreur de connexion :', error);

        const friendlyErrors = {
            'Invalid login credentials':
                'Adresse e-mail ou mot de passe incorrect.',
            'Email not confirmed':
                'Votre adresse e-mail n’a pas encore été confirmée.',
            'Too many requests':
                'Trop de tentatives. Réessayez plus tard.'
        };

        showMessage(
            friendlyErrors[error.message] ||
            error.message ||
            'Une erreur est survenue pendant la connexion.'
        );

    } finally {
        setLoading(false);
    }
});

// Récupération du mot de passe
forgotPassword.addEventListener('click', async () => {
    clearMessage();

    const email = emailInput.value.trim();

    if (!email) {
        showMessage(
            'Saisissez votre adresse e-mail pour recevoir le lien de récupération.'
        );

        emailInput.focus();
        return;
    }

    forgotPassword.disabled = true;

    try {
        await resetPassword(email);

        showMessage(
            'Si cette adresse correspond à un compte, un lien de récupération sera envoyé.',
            'success'
        );

    } catch (error) {
        showMessage(
            error.message || 'Impossible d’envoyer le lien.'
        );

    } finally {
        forgotPassword.disabled = false;
    }
});

// Démarrage
checkExistingSession();
