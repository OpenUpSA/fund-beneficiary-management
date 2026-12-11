/**
 * Import organisations (LDAs) and their login users from a CSV, and link each
 * one to a fund.
 *
 *   yarn import-orgs orgs.csv --po sihle@openup.org.za            # dry run
 *   yarn import-orgs orgs.csv --po sihle@openup.org.za --commit   # write
 *
 * CSV columns (header names, case-insensitive):
 *   Organisation, Fund, Country, Contact Person, email
 * Other columns (e.g. Tier) are ignored. The email cell may hold several
 * addresses separated by ; or / — the first is the login, the rest are kept on
 * the org's contact record.
 *
 * For each row:
 *   - Org already in GMS (its contact email belongs to the org's member user, or
 *     an org with the same name exists): nothing is created; the org is linked
 *     to the fund if it isn't already. Existing fund links are kept.
 *   - New org: creates the org (country, region, email, programme officer), a
 *     contact record, a USER login that is a member of the org, and the fund
 *     link (the fund's default amount and dates).
 *
 * No emails are sent. New users get a random password they don't know; they
 * set their own through a set-password email sent separately, or "Forgot
 * password".
 *
 * Every row is checked before anything is written. If any row has a problem,
 * nothing is written. --commit writes everything in one transaction.
 */
import { PrismaClient, Role, Prisma } from '@prisma/client'
import { parseCsv, pickField, isValidEmail } from '../lib/csv'
import { createHash } from '../lib/hash'
import { randomBytes } from 'crypto'
import * as fs from 'fs'

const prisma = new PrismaClient()

const COMMIT = process.argv.includes('--commit')
const CSV_ARG = process.argv[2]
const poIndex = process.argv.indexOf('--po')
const PO_EMAIL = poIndex !== -1 ? process.argv[poIndex + 1]?.trim().toLowerCase() : undefined

// Regions as the existing orgs use them.
const REGION_BY_COUNTRY: Record<string, string> = {
  'nigeria': 'West', 'ghana': 'West', 'sierra leone': 'West', 'guinea': 'West', 'togo': 'West', 'mali': 'West',
  'kenya': 'East', 'uganda': 'East', 'tanzania': 'East',
  'cameroon': 'Central', 'democratic republic of the congo': 'Central',
  'zimbabwe': 'South', 'zambia': 'South', 'malawi': 'South', 'namibia': 'South', 'lesotho': 'South',
  'mozambique': 'South', 'south africa': 'South',
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
// "Dr, Godfrey Malembeka" -> "Dr Godfrey Malembeka"; "Dr X KAMGA," -> "Dr X KAMGA"
const cleanPerson = (s: string) => clean(s.replace(/,/g, ' '))
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

type Row = {
  line: number
  name: string
  fundName: string
  country: string
  region: string
  person: string
  login: string
  otherEmails: string[]
  errors: string[]
}

type Plan =
  | { kind: 'existing'; row: Row; ldaId: number; ldaName: string; fundId: number; alreadyLinked: boolean }
  | { kind: 'new'; row: Row; fundId: number }

async function main() {
  if (!CSV_ARG || !PO_EMAIL) {
    console.error('Usage: yarn import-orgs <file.csv> --po <programme officer email> [--commit]')
    process.exit(1)
  }
  if (!fs.existsSync(CSV_ARG)) {
    console.error(`File not found: ${CSV_ARG}`)
    process.exit(1)
  }

  console.log(`${COMMIT ? 'COMMIT' : 'DRY RUN'} — ${CSV_ARG}\n`)

  const rows: Row[] = parseCsv(fs.readFileSync(CSV_ARG, 'utf8')).map((r, i) => {
    const emails = pickField(r, ['email']).split(/[;/]/).map((e) => e.trim().toLowerCase()).filter(Boolean)
    const country = clean(pickField(r, ['Country']))
    const row: Row = {
      line: i + 2,
      name: clean(pickField(r, ['Organisation'])),
      fundName: clean(pickField(r, ['Fund'])),
      country,
      region: REGION_BY_COUNTRY[country.toLowerCase()] ?? '',
      person: cleanPerson(pickField(r, ['Contact Person'])),
      login: emails[0] ?? '',
      otherEmails: emails.slice(1),
      errors: [],
    }
    if (!row.name) row.errors.push('no organisation name')
    if (!row.fundName) row.errors.push('no fund')
    if (!row.person) row.errors.push('no contact person')
    if (!row.country) row.errors.push('no country')
    else if (!row.region) row.errors.push(`no region known for country "${country}"`)
    for (const e of emails) if (!isValidEmail(e)) row.errors.push(`invalid email "${e}"`)
    if (!row.login) row.errors.push('no email')
    return row
  })

  // Duplicates inside the file
  const seenName = new Map<string, number>()
  const seenEmail = new Map<string, number>()
  for (const row of rows) {
    const n = norm(row.name)
    if (seenName.has(n)) row.errors.push(`same organisation as line ${seenName.get(n)}`)
    else seenName.set(n, row.line)
    if (row.login) {
      if (seenEmail.has(row.login)) row.errors.push(`same email as line ${seenEmail.get(row.login)}`)
      else seenEmail.set(row.login, row.line)
    }
  }

  // Programme officer
  const po = await prisma.user.findUnique({ where: { email: PO_EMAIL }, select: { id: true, name: true, role: true } })
  if (!po || po.role !== Role.PROGRAMME_OFFICER) {
    console.error(`--po ${PO_EMAIL}: ${po ? `is ${po.role}, not PROGRAMME_OFFICER` : 'no such user'}`)
    process.exit(1)
  }

  // Funds
  const funds = await prisma.fund.findMany({
    select: { id: true, name: true, defaultAmount: true, fundingStart: true, fundingEnd: true },
  })
  const fundByName = new Map(funds.map((f) => [f.name.toLowerCase(), f]))

  // Existing orgs and users
  const ldas = await prisma.localDevelopmentAgency.findMany({
    select: { id: true, name: true, fundLocalDevelopmentAgencies: { select: { fundId: true } } },
  })
  const ldaByNorm = new Map(ldas.map((l) => [norm(l.name), l]))
  const ldaById = new Map(ldas.map((l) => [l.id, l]))
  const allEmails = rows.flatMap((r) => [r.login, ...r.otherEmails]).filter(Boolean)
  const users = await prisma.user.findMany({
    where: { email: { in: allEmails, mode: 'insensitive' } },
    select: { email: true, role: true, ldaMembership: { select: { localDevelopmentAgencyId: true } } },
  })
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]))

  const plans: Plan[] = []
  for (const row of rows) {
    const fund = fundByName.get(row.fundName.toLowerCase())
    if (!fund) row.errors.push(`no fund named "${row.fundName}"`)
    else if (fund.defaultAmount === null) row.errors.push(`fund "${fund.name}" has no default amount`)

    // An org is "existing" if one of its emails is a member user, or its name matches.
    const memberLdaIds = Array.from(new Set(
      [row.login, ...row.otherEmails]
        .map((e) => userByEmail.get(e)?.ldaMembership?.localDevelopmentAgencyId)
        .filter((id): id is number => id !== undefined)
    ))
    const byName = ldaByNorm.get(norm(row.name))
    if (memberLdaIds.length > 1) row.errors.push(`emails belong to users of different orgs (ids ${memberLdaIds.join(', ')})`)
    if (byName && memberLdaIds.length === 1 && byName.id !== memberLdaIds[0]) {
      row.errors.push(`name matches org #${byName.id} but email belongs to org #${memberLdaIds[0]}`)
    }
    const existing = memberLdaIds.length === 1 ? ldaById.get(memberLdaIds[0]) : byName

    if (!existing) {
      const loginUser = userByEmail.get(row.login)
      if (loginUser) row.errors.push(`${row.login} is already a ${loginUser.role} user with no org`)
    }

    if (row.errors.length || !fund) continue
    if (existing) {
      plans.push({
        kind: 'existing', row, ldaId: existing.id, ldaName: existing.name, fundId: fund.id,
        alreadyLinked: existing.fundLocalDevelopmentAgencies.some((l) => l.fundId === fund.id),
      })
    } else {
      plans.push({ kind: 'new', row, fundId: fund.id })
    }
  }

  // Report
  const bad = rows.filter((r) => r.errors.length)
  const fundName = (id: number) => funds.find((f) => f.id === id)!.name
  const existingPlans = plans.filter((p): p is Extract<Plan, { kind: 'existing' }> => p.kind === 'existing')
  const newPlans = plans.filter((p): p is Extract<Plan, { kind: 'new' }> => p.kind === 'new')

  console.log(`Programme officer for new orgs: ${po.name} (${PO_EMAIL})\n`)

  console.log(`ALREADY IN GMS (${existingPlans.length}) — nothing created, linked to the fund:`)
  for (const p of existingPlans) {
    const renamed = p.ldaName !== p.row.name ? `   [sheet: "${p.row.name}"]` : ''
    console.log(`  #${p.ldaId} ${p.ldaName} → ${fundName(p.fundId)}${p.alreadyLinked ? ' (already linked, skip)' : ''}${renamed}`)
  }

  console.log(`\nNEW (${newPlans.length}) — org + contact + login user + fund link:`)
  for (const p of newPlans) {
    const r = p.row
    const extra = r.otherEmails.length ? ` (also: ${r.otherEmails.join(', ')})` : ''
    console.log(`  ${r.name} | ${r.country} (${r.region}) | ${r.person} <${r.login}>${extra} → ${fundName(p.fundId)}`)
  }

  const perFund = new Map<number, number>()
  for (const p of plans) if (p.kind === 'new' || !p.alreadyLinked) perFund.set(p.fundId, (perFund.get(p.fundId) ?? 0) + 1)
  console.log('\nNew fund links:')
  for (const [id, n] of Array.from(perFund)) {
    const f = funds.find((x) => x.id === id)!
    console.log(`  ${f.name}: ${n} × ${Number(f.defaultAmount)} | ${f.fundingStart.toISOString().slice(0, 10)} → ${f.fundingEnd.toISOString().slice(0, 10)}`)
  }

  if (bad.length) {
    console.log(`\nPROBLEMS (${bad.length}) — nothing will be written until these are fixed:`)
    for (const r of bad) console.log(`  line ${r.line} "${r.name}": ${r.errors.join('; ')}`)
    process.exit(1)
  }

  if (!COMMIT) {
    console.log('\nDry run — nothing written. Re-run with --commit to apply.')
    return
  }

  // Hash passwords before the transaction so it stays short.
  const hashes = new Map<string, string>()
  for (const p of newPlans) hashes.set(p.row.login, await createHash(randomBytes(32).toString('hex')))

  const touchedFunds = Array.from(perFund.keys())
  await prisma.$transaction(async (tx) => {
    const link = (fundId: number, ldaId: number) => {
      const f = funds.find((x) => x.id === fundId)!
      return tx.fundLocalDevelopmentAgency.create({
        data: {
          fundId, localDevelopmentAgencyId: ldaId,
          fundingStart: f.fundingStart, fundingEnd: f.fundingEnd,
          fundingStatus: 'Active', amountType: 'USE_DEFAULT', amount: f.defaultAmount as Prisma.Decimal,
        },
      })
    }

    for (const p of existingPlans) if (!p.alreadyLinked) await link(p.fundId, p.ldaId)

    for (const p of newPlans) {
      const r = p.row
      const lda = await tx.localDevelopmentAgency.create({
        data: {
          name: r.name,
          about: '',
          programmeOfficer: { connect: { id: po.id } },
          developmentStage: { connect: { id: 1 } },
          organisationDetail: { create: { email: r.login, country: r.country, region: r.region } },
          operations: { create: {} },
          contacts: { create: { name: r.person, email: r.login, info: r.otherEmails.join('; ') } },
        },
      })
      await tx.user.create({
        data: {
          name: r.person,
          email: r.login,
          role: Role.USER,
          approved: true,
          passwordHash: hashes.get(r.login)!,
          ldaMembership: { create: { localDevelopmentAgencyId: lda.id } },
        },
      })
      await link(p.fundId, lda.id)
    }

    // Keep each fund's funded total in step, as app/api/fund-lda does.
    for (const fundId of touchedFunds) {
      const links = await tx.fundLocalDevelopmentAgency.findMany({ where: { fundId }, select: { amount: true } })
      const total = links.reduce((s, l) => s + (l.amount ? Number(l.amount) : 0), 0)
      await tx.fund.update({ where: { id: fundId }, data: { fundedAmount: total } })
    }
  }, { timeout: 300_000, maxWait: 30_000 })

  console.log(`\nDone — ${newPlans.length} orgs and users created, ${Array.from(perFund.values()).reduce((a, b) => a + b, 0)} fund links added. No emails sent.`)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(() => prisma.$disconnect())
