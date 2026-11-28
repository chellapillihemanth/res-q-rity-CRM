// Apollo.io CSV import -> prospects (accounts) + contacts, with de-duplication.
// Send dry_run=true first to see what WOULD happen; nothing is saved in a dry run.
const { parse } = require('csv-parse/sync');
const { pool } = require('../config/db');
const accountModel = require('../models/accountModel');
const contactModel = require('../models/contactModel');
const userModel = require('../models/userModel');
const auditModel = require('../models/auditModel');
const { isAdmin } = require('../middlewares/auth');
const { extractDomain, toId } = require('../utils/helpers');
const AppError = require('../utils/AppError');

const MAX_ROWS = 5000;

// Apollo has changed export headers over time, so we accept several names per field.
// Header names are compared after lowercasing and removing everything except letters/numbers.
const COLUMN_ALIASES = {
  company: ['company', 'companyname', 'accountname', 'organizationname', 'organization'],
  website: ['website', 'companywebsite', 'websiteurl', 'companydomain', 'domain'],
  apolloAccountId: ['apolloaccountid', 'accountid', 'organizationid'],
  industry: ['industry'],
  employees: ['employees', 'numberofemployees', 'estimatednumemployees', 'companysize'],
  city: ['companycity', 'city'],
  companyLinkedin: ['companylinkedinurl'],
  firstName: ['firstname'],
  lastName: ['lastname'],
  fullName: ['name', 'fullname', 'contactname'],
  title: ['title', 'jobtitle'],
  email: ['email', 'emailaddress', 'workemail'],
  phone: ['mobilephone', 'directphone', 'workdirectphone', 'corporatephone', 'phone', 'phonenumber'],
  personLinkedin: ['personlinkedinurl', 'linkedinurl', 'linkedin'],
  apolloContactId: ['apollocontactid', 'contactid', 'personid'],
};

const normalizeHeader = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');

function buildRowReader(headers) {
  const normalized = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));
  const columnFor = {};
  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    const match = aliases.map((a) => normalized.find((h) => h.norm === a)).find(Boolean);
    if (match) columnFor[field] = match.raw;
  }
  return {
    mapped: columnFor,
    read: (row, field) => {
      const col = columnFor[field];
      const value = col ? row[col] : undefined;
      return value === undefined || value === null || String(value).trim() === '' ? null : String(value).trim();
    },
  };
}

async function importApollo(req, res) {
  if (!req.file) throw new AppError(400, 'Upload a CSV file in the "file" field');
  const dryRun = String(req.body.dry_run) === 'true';

  let ownerId = req.user.id;
  if (isAdmin(req.user) && req.body.owner_id) {
    ownerId = toId(req.body.owner_id, 'owner_id');
    if (!(await userModel.findById(ownerId))) throw new AppError(400, 'Owner not found');
  }

  let rows;
  try {
    rows = parse(req.file.buffer, { columns: true, skip_empty_lines: true, trim: true, bom: true, relax_column_count: true });
  } catch (err) {
    throw new AppError(400, `Could not read CSV: ${err.message}`);
  }
  if (rows.length === 0) throw new AppError(400, 'The CSV file is empty');
  if (rows.length > MAX_ROWS) throw new AppError(400, `Too many rows (max ${MAX_ROWS} per import)`);

  const reader = buildRowReader(Object.keys(rows[0]));
  if (!reader.mapped.company) {
    throw new AppError(400, 'Could not find a company name column (expected "Company" or "Company Name")');
  }

  const summary = {
    dry_run: dryRun,
    rows: rows.length,
    accounts_created: 0,
    accounts_matched: 0,
    contacts_created: 0,
    contacts_skipped: 0,
    rows_skipped: 0,
    errors: [],
    columns_mapped: reader.mapped,
  };

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const line = i + 2; // +1 for header, +1 for 1-based lines
      const companyName = reader.read(row, 'company');
      if (!companyName) {
        summary.rows_skipped++;
        summary.errors.push({ line, error: 'Missing company name' });
        continue;
      }

      const email = reader.read(row, 'email')?.toLowerCase() || null;
      const apolloAccountId = reader.read(row, 'apolloAccountId');
      const domain = extractDomain(reader.read(row, 'website')) || extractDomain(email);

      // Find existing account: Apollo id -> domain -> exact name.
      let account =
        (apolloAccountId && (await accountModel.findByApolloId(apolloAccountId, conn))) ||
        (domain && (await accountModel.findByDomain(domain, conn))) ||
        (await accountModel.findByName(companyName, conn));

      if (account && account.deleted_at) {
        summary.rows_skipped++;
        summary.errors.push({ line, error: `"${companyName}" was deleted before, skipped` });
        continue;
      }

      if (account) {
        summary.accounts_matched++;
      } else {
        const employees = parseInt(String(reader.read(row, 'employees') || '').replace(/[^0-9]/g, ''), 10);
        const record = {
          name: companyName,
          domain,
          website: reader.read(row, 'website'),
          industry: reader.read(row, 'industry'),
          employee_count: Number.isInteger(employees) ? employees : null,
          city: reader.read(row, 'city'),
          linkedin_url: reader.read(row, 'companyLinkedin'),
          source: 'apollo',
          apollo_id: apolloAccountId,
          lifecycle_stage: 'prospect',
          owner_id: ownerId,
          created_by: req.user.id,
        };
        const newId = await accountModel.create(record, conn);
        await accountModel.addStageHistory({ accountId: newId, fromStage: null, toStage: 'prospect', changedBy: req.user.id }, conn);
        account = { id: newId };
        summary.accounts_created++;
      }

      // Contact (person) on that row, if any.
      const fullName =
        reader.read(row, 'fullName') ||
        [reader.read(row, 'firstName'), reader.read(row, 'lastName')].filter(Boolean).join(' ') ||
        null;
      if (!fullName && !email) continue;

      if (email && (await contactModel.findByAccountAndEmail(account.id, email, conn))) {
        summary.contacts_skipped++;
        continue;
      }
      await contactModel.create(
        {
          account_id: account.id,
          name: fullName || email,
          title: reader.read(row, 'title'),
          email,
          phone: reader.read(row, 'phone'),
          linkedin_url: reader.read(row, 'personLinkedin'),
          apollo_id: reader.read(row, 'apolloContactId'),
        },
        conn
      );
      summary.contacts_created++;
    }

    if (dryRun) {
      await conn.rollback();
    } else {
      await auditModel.log(
        {
          actorId: req.user.id,
          entity: 'import',
          entityId: 0,
          action: 'apollo_import',
          after: { file: req.file.originalname, ...summary, errors: summary.errors.length },
        },
        conn
      );
      await conn.commit();
    }
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  summary.errors = summary.errors.slice(0, 50);
  res.json(summary);
}

module.exports = { importApollo };
