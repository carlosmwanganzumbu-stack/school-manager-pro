
import { supabase } from '../config/supabase.js';

/* =========================================
   SCHOOL MANAGER PRO
   SERVICE : RAPPORTS FINANCIERS
========================================= */

function ensureSchool(schoolId) {
    if (!schoolId) {
        throw new Error('Établissement non identifié.');
    }
}

function ensureValidDates(startDate, endDate) {
    if (!startDate || !endDate) {
        throw new Error('Veuillez choisir une période valide.');
    }

    if (new Date(startDate) > new Date(endDate)) {
        throw new Error('La date de début dépasse la date de fin.');
    }
}

function getDateRange(startDate, endDate) {
    ensureValidDates(startDate, endDate);

    return {
        start: new Date(`${startDate}T00:00:00`).toISOString(),
        end: new Date(`${endDate}T23:59:59.999`).toISOString()
    };
}

/* =========================================
   CHARGEMENT DES PAIEMENTS
========================================= */

export async function getReportPayments(
    schoolId,
    startDate,
    endDate
) {
    ensureSchool(schoolId);

    const range = getDateRange(startDate, endDate);

    const { data, error } = await supabase
        .from('payments')
        .select(`
            id,
            payment_reference,
            student_id,
            cashier_user_id,
            amount_tendered,
            net_amount,
            currency,
            status,
            recorded_at,
            cash_session_id
        `)
        .eq('school_id', schoolId)
        .gte('recorded_at', range.start)
        .lte('recorded_at', range.end)
        .order('recorded_at', { ascending: false });

    if (error) throw error;

    return data || [];
}

/* =========================================
   CHARGEMENT DES SESSIONS DE CAISSE
========================================= */

export async function getReportCashSessions(
    schoolId,
    startDate,
    endDate
) {
    ensureSchool(schoolId);

    const range = getDateRange(startDate, endDate);

    const { data, error } = await supabase
        .from('cash_sessions')
        .select(`
            id,
            cashier_user_id,
            status,
            opened_at,
            closed_at,
            discrepancy_cdf,
            discrepancy_usd,
            declared_closing_cdf,
            declared_closing_usd,
            calculated_closing_cdf,
            calculated_closing_usd
        `)
        .eq('school_id', schoolId)
        .gte('opened_at', range.start)
        .lte('opened_at', range.end)
        .order('opened_at', { ascending: false });

    if (error) throw error;

    return data || [];
}

/* =========================================
   REPARTITION PAR CATEGORIE
========================================= */

export async function getReportCategories(
    schoolId,
    payments
) {
    ensureSchool(schoolId);

    if (!payments.length) return [];

    const paymentIds = payments.map(payment => payment.id);

    const { data: allocations, error: allocationError } =
        await supabase
            .from('payment_allocations')
            .select(`
                payment_id,
                obligation_id,
                amount_credited,
                fee_currency
            `)
            .eq('school_id', schoolId)
            .in('payment_id', paymentIds);

    if (allocationError) throw allocationError;

    if (!allocations?.length) return [];

    const obligationIds = [
        ...new Set(
            allocations
                .map(item => item.obligation_id)
                .filter(Boolean)
        )
    ];

    const { data: obligations, error: obligationError } =
        await supabase
            .from('student_fee_obligations')
            .select('id, fee_category_id')
            .eq('school_id', schoolId)
            .in('id', obligationIds);

    if (obligationError) throw obligationError;

    const categoryIds = [
        ...new Set(
            (obligations || [])
                .map(item => item.fee_category_id)
                .filter(Boolean)
        )
    ];

    let categories = [];

    if (categoryIds.length) {
        const { data, error } = await supabase
            .from('fee_categories')
            .select('id, name')
            .eq('school_id', schoolId)
            .in('id', categoryIds);

        if (error) throw error;

        categories = data || [];
    }

    const obligationMap = new Map(
        (obligations || []).map(item => [item.id, item])
    );

    const categoryMap = new Map(
        categories.map(item => [item.id, item.name])
    );

    const totals = new Map();

    allocations.forEach(allocation => {
        const obligation = obligationMap.get(
            allocation.obligation_id
        );

        const categoryId = obligation?.fee_category_id || 'unknown';

        const categoryName =
            categoryMap.get(categoryId) || 'Catégorie non définie';

        if (!totals.has(categoryId)) {
            totals.set(categoryId, {
                categoryId,
                name: categoryName,
                payments: new Set(),
                CDF: 0,
                USD: 0
            });
        }

        const item = totals.get(categoryId);

        item.payments.add(allocation.payment_id);

        if (allocation.fee_currency === 'CDF') {
            item.CDF += Number(allocation.amount_credited || 0);
        }

        if (allocation.fee_currency === 'USD') {
            item.USD += Number(allocation.amount_credited || 0);
        }
    });

    return [...totals.values()].map(item => ({
        categoryId: item.categoryId,
        name: item.name,
        paymentCount: item.payments.size,
        CDF: item.CDF,
        USD: item.USD
    }));
}

/* =========================================
   RAPPORT COMPLET
========================================= */

export async function getFinancialReport(
    schoolId,
    startDate,
    endDate
) {
    ensureSchool(schoolId);

    const [payments, sessions] = await Promise.all([
        getReportPayments(schoolId, startDate, endDate),
        getReportCashSessions(schoolId, startDate, endDate)
    ]);

    const categories = await getReportCategories(
        schoolId,
        payments
    );

    const totals = {
        payments: payments.length,
        CDF: 0,
        USD: 0,
        sessions: sessions.length
    };

    payments.forEach(payment => {
        const amount = Number(payment.amount_tendered || 0);

        if (payment.currency === 'CDF') {
            totals.CDF += amount;
        }

        if (payment.currency === 'USD') {
            totals.USD += amount;
        }
    });

    return {
        totals,
        payments,
        sessions,
        categories
    };
}
