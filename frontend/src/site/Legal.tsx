import React, { useEffect } from 'react';
import { formatPrice } from '../services/api';
import { useSession } from '../session';
import { Footer, Header } from './Site';

export const LegalPage: React.FC<{ page: 'terms' | 'privacy' }> = ({ page }) => {
  useEffect(() => {
    window.scrollTo(0, 0);
    const before = document.title;
    document.title = `${page === 'terms' ? 'Terms and Conditions' : 'Privacy'} | Daily Drop`;
    return () => {
      document.title = before;
    };
  }, [page]);
  return (
    <>
      <Header />
      <main id="main" className="mx-auto max-w-3xl px-4 py-12 sm:px-6">{page === 'terms' ? <Terms /> : <Privacy />}</main>
      <Footer />
    </>
  );
};

const Part: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mt-8">
    <h2 className="text-lg font-semibold">{title}</h2>
    <div className="mt-2 space-y-3 text-brand-muted">{children}</div>
  </section>
);

/** The wording customers agree to. If it changes, change TERMS_VERSION on the server too. */
const Terms: React.FC = () => {
  const { config } = useSession();
  return (
    <article>
      <h1 className="text-3xl font-bold">Terms and Conditions</h1>
      <p className="mt-2 text-brand-muted">Commercial kitchen and storage licensing agreement, Perth, Western Australia.{config?.terms_version && ` Version ${config.terms_version}.`}</p>
      {config?.seller && <p className="mt-1 text-brand-muted">{config.seller.legal_name}{config.seller.abn && `, ABN ${config.seller.abn}`}</p>}
      <Part title="Premises"><p>Daily Drop Commercial Kitchen Hub 1, Unit 1, 1 Lichfield Street, Victoria Park, Western Australia 6101.</p></Part>
      <Part title="1. Regulatory compliance and food safety (WA Food Act 2008)"><p>The Hirer acknowledges and agrees that all food preparation within the kitchen premises must strictly comply with the Western Australia Food Act 2008, the Food Safety Standards (Australia New Zealand Food Standards Code 3.2.2 and 3.2.2A), and Town of Victoria Park Environmental Health guidelines. The Hirer must possess an active Food Safety Supervisor (FSS) certificate and provide it upon registration.</p></Part>
      <Part title="2. Public liability insurance"><p>The Hirer must maintain an active Public and Products Liability Insurance policy with a minimum indemnity of $10,000,000 (AUD) per occurrence. A valid Certificate of Currency (COC) must be lodged prior to commencement of kitchen operations or storage occupancy.</p></Part>
      <Part title="3. Facility care, hygiene and cleaning protocol"><p>All commercial equipment, including 6-burner gas ranges, Moffat convection ovens, floor fryers, planetary mixer, prep benches, cool room, and freezer storage, must be thoroughly sanitised and returned to immaculate commercial standard before the scheduled departure time. All bins must be lined and disposed into external commercial waste bins. Failure to clean will incur a $150 minimum commercial cleaning deduction.</p></Part>
      <Part title="4. Storage space terms and restrictions (max 2 bay limit)"><p>Dry storage, cool room, and freezer bays are restricted to licensed tenants with a strict maximum facility capacity of two (2) tenants at any time. All stored items, crates, and containers must be clearly labelled with the Hirer's business name, date of entry, and expiry date. Raw and cooked foods must be stored in compliant separation. Daily Drop reserves the right to dispose of unlabelled or out-of-date items.</p></Part>
      <Part title="5. Electronic door access and security"><p>Unique electronic keyless PIN access is issued solely to authorised registered personnel. Codes must never be shared with unauthorised third parties. 24/7 CCTV surveillance operates in common kitchen and storage zones for safety, security, and insurance integrity.</p></Part>
      <Part title="6. Payment terms and security bond"><p>Slots are tentatively reserved upon application and officially confirmed only upon receipt of payment via bank transfer or PayID. A standard refundable security bond ({formatPrice(config?.security_deposit ?? 750)} for kitchen rental, {formatPrice(config?.storage_pricing?.security_deposit ?? 200)} for storage) is held and returned promptly post-shift inspection.</p></Part>
    </article>
  );
};

/** Describes what this system actually does with personal information. */
const Privacy: React.FC = () => {
  const { config } = useSession();
  const contact = config ? <><a className="underline" href={`mailto:${config.kitchen_email}`}>{config.kitchen_email}</a> or {config.kitchen_phone}</> : 'our contact details below';
  const list = 'list-disc space-y-1 pl-5';
  return (
    <article>
      <h1 className="text-3xl font-bold">Privacy notice</h1>
      <p className="mt-2 text-brand-muted">How {config?.seller?.legal_name || 'Daily Drop'} handles your personal information when you use this website.</p>
      <Part title="What we collect">
        <ul className={list}>
          <li>Your name, email, phone number, business name and ABN.</li>
          <li>Your bookings, invoices, and the payment details staff record, such as a transfer reference. We do not collect card numbers.</li>
          <li>The food safety and insurance documents you upload.</li>
          <li>Messages you send us.</li>
          <li>Sign-in and security records, such as when you last signed in. Staff actions are logged with an IP address.</li>
        </ul>
        <p>CCTV also operates in shared areas of the kitchen, as set out in the Terms and Conditions.</p>
      </Part>
      <Part title="Why we use it"><p>To run your account and bookings, issue tax invoices, return bonds, check that food safety and insurance requirements are met, answer you, and keep the service secure. We do not sell your information or use it for advertising.</p></Part>
      <Part title="Who can see it">
        <p>Our staff, according to their role. We also use service providers to host the website and database and to send email, and we may copy booking records to a Google spreadsheet for our own reporting. Some of these providers may store information outside Australia. We may also disclose information when the law requires it.</p>
        <p>Our finance staff can use an AI assistant for questions about invoice totals. It receives amounts, dates and invoice numbers, not customer names.</p>
      </Part>
      <Part title="Cookies and storage in your browser"><p>We do not use advertising or tracking cookies. If you sign in, your browser stores what it needs to keep you signed in, until you sign out.</p></Part>
      <Part title="How we protect it"><p>Passwords are stored in a scrambled form that we cannot read. Access is limited by role, sensitive staff actions are logged, and documents can only be opened by you and authorised staff.</p></Part>
      <Part title="How long we keep it"><p>We keep booking and invoice records for as long as tax and other laws require. Ask us if you want your account closed or your documents removed.</p></Part>
      <Part title="Seeing, correcting or complaining"><p>You can see and correct your details, and download a copy of your information, under Account. For anything else, contact {contact}. If you are not happy with our answer, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.</p></Part>
    </article>
  );
};
