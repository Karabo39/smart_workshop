# Smart Workshop

Smart Workshop is a vehicle repair and workshop management application. The local preview uses sample data and stores records in the current browser. Use sample records for evaluation.

## Open the local preview

Open [Smart Workshop Demo.html](Smart%20Workshop%20Demo.html) in Chrome or Edge. No server or account is required. If the preview is already open, reload that tab. The local HTML file and the local web server have separate browser storage.

To run the same preview from a local web server, run `npm.cmd run demo` and open [the workshop](http://127.0.0.1:3000). Use Node.js 24 or later. After changing source files, run `npm.cmd run demo:offline` to rebuild the standalone HTML file.

## Try the repair workflow

1. Under **Customers & vehicles**, add a customer and vehicle. Under **Bookings & intake**, register damage, vehicle condition, accessories, photos and acknowledgement. The booking opens a draft job card.
2. Open the job card and select **Open repair workspace**. Create a quotation, print it if needed, and record the customer's approval or rejection. Revisions retain previous versions. Approval can cover selected lines.
3. Add required parts, receive customer-supplied or purchased parts, or allocate inventory. Assign repair tasks and record progress with separate internal and customer-visible notes and photos.
4. Complete repair tasks and move the job to **Quality Check**. Pass the inspection with the checklist and a photo, or record corrective work. Issue the invoice, record allocated payments and any linked refunds, and complete handover after settlement.
5. Open **Job history** for intake, audit history, cases and the customer-information preview. The **Email drafts** module previews milestone messages and can open them in a mail app.

## Other workshop modules

- **Site visits** calculates travel from a configurable per-kilometre rate, one-way or return distance, and minimum call-out fee. Approve travel on the quotation before dispatch.
- **Inventory & services**, **Suppliers** and **Quick sales** manage basic stock, supplier details, service prices and walk-in transactions. Product sales deduct stock. Receipts, quotations, purchase orders, invoices and handover records can be printed or saved as PDFs.
- **Workshop calendar**, **Reports** and **Workshop settings** cover upcoming work, filtered job reports with CSV and print export, rate and VAT settings, and an employee roster.

## Shared version and outstanding work

The current delivery prioritises local workflows. Live authentication, tenant accounts, customer links, automated email and shared file storage require a backend and deployment. Supabase setup was deferred. The existing Supabase migration and Next.js connection cover the original customers, vehicles, intake and draft job card slice. The expanded local operations use browser storage.

The local preview uses recorded or typed acknowledgements, a customer-facing view inside the workshop, and printable documents. Full signature capture, customer self-service, staff invitations and enforcement of granular permissions, financial credit notes, supplier invoice uploads and variance reconciliation, advanced warranty and insurance workflows, advanced reporting, and operational compliance checks remain outstanding.

For the Next.js project, run `npm.cmd ci`, `npm.cmd run check` and `npm.cmd run build`. Running Next.js without Supabase settings opens the demo. The included migration is ready for a separate development project when backend work resumes. Keep real customer and financial data in an appropriately secured shared deployment.

