-- EMPLOYE REPORT: Restrict subscriptions SELECT policy strictly to Super Admin and Company Admin
-- Employees must never read or access company subscription/payment records.

DROP POLICY IF EXISTS subscriptions_select ON public.subscriptions;
CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT TO authenticated
USING (
    public.is_super_admin()
    OR public.is_company_admin(company_id)
);
