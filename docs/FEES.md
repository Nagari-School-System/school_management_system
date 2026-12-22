# Finance reconciliation

Apply the fees migrations. Keep existing fee structures and invoice items as gross charges. The invoice total is net of approved credits. Historical payments receive stable NG receipt numbers derived from the payment ID. Use Fees → Schedule and receipts for postings. Receipts are read-only in Django admin.

POST /api/finance/invoices/ID/ with a bearer token. Monetary values are decimal strings rounded half up to two places. Cashiers and leadership can record payments with kind payment, amount, method (BANK, CASH or CARD) and a unique reference. After a timeout, check the ledger before retrying the same reference. Online checkout is excluded.

- Use kind plan and instalments with ISO due dates and amounts adding up to the net total. Payment covers the oldest due amounts first. A replacement plan supersedes the prior one.
- A sibling credit needs a shared guardian. A scholarship needs leadership approval. Supply kind sibling or scholarship, amount and reason. One of each is allowed per invoice. Credits reduce the last instalments first.
- Use kind reverse with receipt and reason to void the entire original payment once. The historical payment stays visible. Reconcile against net paid excluding reversed receipts.
- Finance roles can download GET /api/finance/arrears/ as CSV. Only past due balances appear. Families see their own or linked invoices without private reasons. Preserve adjustment tables during rollback. Freeze posting and reports until reversals reconcile, since legacy sums include reversed payments.
