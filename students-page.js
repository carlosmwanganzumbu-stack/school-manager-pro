
import { supabase } from '../config/supabase.js';

import {
    getUserAccess,
    getCurrentSession
} from '../core/auth.js';

import {
    renderSidebar,
    initializeSidebar
} from '../components/sidebar.js';

const elements = {
    form: document.getElementById('studentForm'),
    name: document.getElementById('studentName'),
    firstName: document.getElementById('studentFirstName'),
    gender: document.getElementById('studentGender'),
    birthDate: document.getElementById('studentBirthDate'),
    birthPlace: document.getElementById('studentBirthPlace'),
    guardian: document.getElementById('studentGuardian'),
    phone: document.getElementById('studentPhone'),
    address: document.getElementById('studentAddress'),
    saveButton: document.getElementById('saveStudentBtn'),
    resetButton: document.getElementById('resetStudentBtn'),
    search: document.getElementById('studentSearch'),
    table: document.getElementById('studentsTableBody'),
    total: document.getElementById('totalStudents'),
    active: document.getElementById('activeStudents'),
    toast: document.getElementById('toastContainer')
};

let currentAccess = null;
let currentUser = null;
let students = [];
let schoolYears = [];
let classes = [];
let selectedExistingStudent = null;
let isSaving = false;

function showToast(message, type = 'success') {
    if (!elements.toast) {
        alert(message);
        return;
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    elements.toast.appendChild(toast);

    setTimeout(() => toast.remove(), 4500);
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

function getFullName() {
    return [
        elements.name?.value.trim() || '',
        elements.firstName?.value.trim() || ''
    ].filter(Boolean).join(' ').replace(/\s+/g, ' ');
}

function getSchoolId() {
    return currentAccess?.schoolId || currentAccess?.school_id || null;
}

function getRole() {
    return currentAccess?.role ||
        currentAccess?.school_role ||
        currentAccess?.membership?.role ||
        null;
}

function isManager() {
    return ['school_admin', 'secretary'].includes(getRole());
}

function renderStatistics() {
    if (elements.total) {
        elements.total.textContent = students.length;
    }

    if (elements.active) {
        elements.active.textContent = students.filter(student =>
            String(student.status || '').toLowerCase() === 'active'
        ).length;
    }
}

function getStudentSearchValue(student) {
    return `${student.full_name || ''} ${student.matricule || ''}`.toLowerCase();
}

function renderStudents() {
    if (!elements.table) return;

    const search = elements.search?.value.trim().toLowerCase() || '';

    const filtered = students.filter(student =>
        getStudentSearchValue(student).includes(search)
    );

    if (!filtered.length) {
        elements.table.innerHTML = `
            <tr><td colspan="6">Aucun élève trouvé.</td></tr>
        `;
        return;
    }

    elements.table.innerHTML = filtered.map(student => `
        <tr>
            <td>${escapeHTML(student.matricule || '—')}</td>
            <td>${escapeHTML(student.full_name || '—')}</td>
            <td>${student.sex === 'M' ? 'Masculin' : student.sex === 'F' ? 'Féminin' : '—'}</td>
            <td>${escapeHTML(student.status || '—')}</td>
            <td>${student.created_at ? new Date(student.created_at).toLocaleDateString('fr-FR') : '—'}</td>
            <td>
                ${isManager() ? `
                    <button type="button"
                        class="student-enroll-btn"
                        data-enroll-student="${escapeHTML(student.id)}">
                        Inscrire
                    </button>
                ` : '—'}
            </td>
        </tr>
    `).join('');

    elements.table.querySelectorAll('[data-enroll-student]').forEach(button => {
        button.addEventListener('click', () => {
            const student = students.find(item =>
                item.id === button.dataset.enrollStudent
            );

            if (student) openExistingStudentEnrollment(student);
        });
    });
}

async function loadStudents() {
    if (elements.table) {
        elements.table.innerHTML = `
            <tr><td colspan="6">Chargement des élèves...</td></tr>
        `;
    }

    const { data, error } = await supabase
        .from('students')
        .select('id, matricule, full_name, sex, status, created_at')
        .eq('school_id', getSchoolId())
        .order('created_at', { ascending: false });

    if (error) throw error;

    students = data || [];
    renderStatistics();
    renderStudents();
}


async function loadSchoolYears() {
    const { data, error } = await supabase
        .from('school_years')
        .select('id, label, status')
        .eq('school_id', getSchoolId())
        .eq('status', 'active')
        .order('created_at', { ascending: false });

    if (error) throw error;

    schoolYears = (data || []).map(year => ({
        id: year.id,
        name: year.label
    }));
}


async function loadClasses() {
    const { data, error } = await supabase
        .from('classes')
        .select('id, name')
        .eq('school_id', getSchoolId())
        .order('name', { ascending: true });

    if (error) throw error;

    classes = data || [];
}

function buildSelectOptions(items, placeholder) {
    return `<option value="">${placeholder}</option>` +
        items.map(item => `
            <option value="${escapeHTML(item.id)}">
                ${escapeHTML(item.name)}
            </option>
        `).join('');
}

function createEnrollmentInterface() {
    if (!elements.form) return;

    let container = document.getElementById('enrollmentFields');

    if (!container) {
        container = document.createElement('div');
        container.id = 'enrollmentFields';

        container.innerHTML = `
            <h3>Inscription scolaire</h3>

            <label for="enrollmentSchoolYear">
                Année scolaire
            </label>
            <select id="enrollmentSchoolYear" required></select>

            <label for="enrollmentClass">
                Classe
            </label>
            <select id="enrollmentClass" required></select>

            <p id="enrollmentHelp">
                Choisissez l'année scolaire et la classe de l'élève.
            </p>
        `;

        const button = elements.saveButton;

        if (button && button.parentElement) {
            button.parentElement.insertBefore(container, button);
        } else {
            elements.form.appendChild(container);
        }
    }

    refreshEnrollmentOptions();
}
function refreshEnrollmentOptions() {
    const yearSelect = document.getElementById('enrollmentSchoolYear');
    const classSelect = document.getElementById('enrollmentClass');

    if (yearSelect) {
        yearSelect.innerHTML = buildSelectOptions(
            schoolYears,
            'Choisir une année scolaire'
        );
    }

    if (classSelect) {
        classSelect.innerHTML = buildSelectOptions(
            classes,
            'Choisir une classe'
        );
    }

    if (!schoolYears.length || !classes.length) {
        showToast(
            'Ajoutez une année scolaire active et des classes avant les inscriptions.',
            'warning'
        );
    }
}

function createExistingStudentEnrollmentInterface() {
    if (document.getElementById('existingEnrollmentPanel')) return;

    const panel = document.createElement('section');
    panel.id = 'existingEnrollmentPanel';
    panel.hidden = true;

    panel.innerHTML = `
        <h3>Inscrire un élève déjà enregistré</h3>
        <p id="existingStudentName"></p>

        <label for="existingSchoolYear">Année scolaire</label>
        <select id="existingSchoolYear"></select>

        <label for="existingClass">Classe</label>
        <select id="existingClass"></select>

        <button type="button" id="confirmExistingEnrollment">
            Enregistrer l'inscription
        </button>

        <button type="button" id="cancelExistingEnrollment">
            Annuler
        </button>
    `;

    elements.table?.closest('table')?.parentElement?.insertAdjacentElement(
        'beforebegin',
        panel
    );

    if (!panel.parentElement) {
        elements.table?.parentElement?.prepend(panel);
    }

    document.getElementById('existingSchoolYear').innerHTML =
        buildSelectOptions(schoolYears, 'Choisir une année scolaire');

    document.getElementById('existingClass').innerHTML =
        buildSelectOptions(classes, 'Choisir une classe');

    document.getElementById('confirmExistingEnrollment')
        .addEventListener('click', enrollExistingStudent);

    document.getElementById('cancelExistingEnrollment')
        .addEventListener('click', () => {
            panel.hidden = true;
            selectedExistingStudent = null;
        });
}

function openExistingStudentEnrollment(student) {
    selectedExistingStudent = student;

    const panel = document.getElementById('existingEnrollmentPanel');
    const name = document.getElementById('existingStudentName');

    if (!panel) return;

    name.textContent =
        `${student.full_name} — Matricule : ${student.matricule || '—'}`;

    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function createEnrollment(studentId, schoolYearId, classId) {
    if (!studentId || !schoolYearId || !classId) {
        throw new Error('Sélectionnez une année scolaire et une classe.');
    }

    const { data: existing, error: searchError } = await supabase
        .from('enrollments')
        .select('id, status, class_id')
        .eq('school_id', getSchoolId())
        .eq('student_id', studentId)
        .eq('school_year_id', schoolYearId)
        .limit(1)
        .maybeSingle();

    if (searchError) throw searchError;

    if (existing) {
        if (existing.class_id !== classId) {
            throw new Error(
                'Cet élève possède déjà une inscription pour cette année scolaire dans une autre classe.'
            );
        }

        throw new Error(
            'Cet élève est déjà inscrit pour cette année scolaire.'
        );
    }

    const { data, error } = await supabase
        .from('enrollments')
        .insert({
            school_id: getSchoolId(),
            student_id: studentId,
            school_year_id: schoolYearId,
            class_id: classId,
            status: 'enrolled',
            enrollment_date: new Date().toISOString().slice(0, 10),
            created_by: currentUser.id
        })
        .select()
        .single();

    if (error) throw error;

    return data;
}

async function createStudent(event) {
    event.preventDefault();

    if (!isManager()) {
        showToast('Vous ne pouvez pas créer un élève.', 'error');
        return;
    }

    if (isSaving) return;

    const fullName = getFullName();
    const yearId = document.getElementById('enrollmentSchoolYear')?.value;
    const classId = document.getElementById('enrollmentClass')?.value;

    if (!fullName) {
        showToast('Saisissez le nom complet de l’élève.', 'error');
        return;
    }

    if (!elements.gender?.value) {
        showToast('Veuillez choisir le sexe.', 'error');
        return;
    }

    if (!yearId || !classId) {
        showToast('Choisissez une année scolaire et une classe.', 'warning');
        return;
    }

    isSaving = true;
    elements.saveButton.disabled = true;
    elements.saveButton.textContent = 'Enregistrement...';

    let createdStudent = null;

    try {
        const { data: duplicates, error: duplicateError } = await supabase
            .from('students')
            .select('id, full_name, matricule')
            .eq('school_id', getSchoolId())
            .ilike('full_name', fullName);

        if (duplicateError) throw duplicateError;

        if (duplicates?.length) {
            throw new Error(
                `Un élève portant ce nom existe déjà (${duplicates[0].matricule || 'sans matricule'}). Utilisez son dossier existant pour l'inscrire.`
            );
        }

        const { data, error } = await supabase
            .from('students')
            .insert({
                school_id: getSchoolId(),
                full_name: fullName,
                sex: elements.gender.value,
                date_of_birth: elements.birthDate?.value || null,
                guardian_name: elements.guardian?.value.trim() || null,
                guardian_phone: elements.phone?.value.trim() || null
            })
            .select('id, matricule, full_name')
            .single();

        if (error) throw error;

        createdStudent = data;

        await createEnrollment(data.id, yearId, classId);

        showToast(
            `Élève et inscription enregistrés. Matricule : ${data.matricule}`,
            'success'
        );

        elements.form.reset();
        refreshEnrollmentOptions();
        await loadStudents();

    } catch (error) {
        console.error('Création élève/inscription :', error);

        if (createdStudent) {
            showToast(
                `L'élève ${createdStudent.matricule} est enregistré, mais son inscription n'a pas été créée : ${error.message}. Utilisez « Inscrire » dans la liste pour terminer.`,
                'warning'
            );
            await loadStudents();
        } else {
            showToast(error.message || 'Impossible d’enregistrer cet élève.', 'error');
        }

    } finally {
        isSaving = false;
        elements.saveButton.disabled = false;
        elements.saveButton.textContent = 'Enregistrer l’élève';
    }
}

async function enrollExistingStudent() {
    if (!selectedExistingStudent) return;

    const yearId = document.getElementById('existingSchoolYear')?.value;
    const classId = document.getElementById('existingClass')?.value;
    const button = document.getElementById('confirmExistingEnrollment');

    if (!yearId || !classId) {
        showToast('Choisissez une année scolaire et une classe.', 'warning');
        return;
    }

    button.disabled = true;
    button.textContent = 'Enregistrement...';

    try {
        await createEnrollment(
            selectedExistingStudent.id,
            yearId,
            classId
        );

        showToast(
            `Inscription créée pour ${selectedExistingStudent.full_name}.`,
            'success'
        );

        document.getElementById('existingEnrollmentPanel').hidden = true;
        selectedExistingStudent = null;

    } catch (error) {
        console.error('Inscription ancien élève :', error);
        showToast(error.message || 'Impossible de créer l’inscription.', 'error');

    } finally {
        button.disabled = false;
        button.textContent = 'Enregistrer l’inscription';
    }
}

function configureStudentPermissions() {
    const isCashier = getRole() === 'cashier';

    if (elements.form) {
        elements.form.hidden = isCashier;
    }

    if (elements.saveButton) {
        elements.saveButton.hidden = isCashier;
    }

    if (elements.resetButton) {
        elements.resetButton.hidden = isCashier;
    }

    if (isCashier) {
        showToast('Mode consultation : vous pouvez consulter les élèves.');
    }
}

async function initialize() {
    try {
        const session = await getCurrentSession();

        if (!session?.user) {
            window.location.replace('index.html');
            return;
        }

        currentUser = session.user;
        currentAccess = await getUserAccess(currentUser);

        const allowedRoles = [
            'school_admin',
            'secretary',
            'cashier'
        ];

        if (!allowedRoles.includes(getRole())) {
            if (getRole() === 'platform_admin') {
                window.location.replace('dashboard.html');
                return;
            }

            throw new Error('Votre rôle ne permet pas d’accéder à cette page.');
        }

        if (!getSchoolId()) {
            throw new Error('Aucun établissement associé à ce compte.');
        }

        renderSidebar({
            role: getRole(),
            email: currentUser.email,
            currentPage: 'students.html'
        });

        initializeSidebar();
        configureStudentPermissions();

        await Promise.all([
            loadSchoolYears(),
            loadClasses()
        ]);

        if (isManager()) {
            createEnrollmentInterface();
            createExistingStudentEnrollmentInterface();
        }

        await loadStudents();

        if (!schoolYears.length) {
            showToast(
                'Aucune année scolaire active. Activez une année scolaire avant de faire les inscriptions.',
                'warning'
            );
        }

        if (!classes.length) {
            showToast(
                'Aucune classe disponible dans cet établissement.',
                'warning'
            );
        }

    } catch (error) {
        console.error('Initialisation élèves :', error);

        showToast(
            error.message || 'Erreur de chargement du module élèves.',
            'error'
        );

        if (elements.table) {
            elements.table.innerHTML = `
                <tr>
                    <td colspan="6">Impossible de charger les élèves.</td>
                </tr>
            `;
        }
    }
}

// ==========================================
// ÉVÉNEMENTS
// ==========================================

if (elements.form) {
    elements.form.addEventListener('submit', createStudent);
}

if (elements.search) {
    elements.search.addEventListener('input', renderStudents);
}

if (elements.resetButton && elements.form) {
    elements.resetButton.addEventListener('click', () => {
        elements.form.reset();
        refreshEnrollmentOptions();
    });
}

// Démarrage du module
initialize();
