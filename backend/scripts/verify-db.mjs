/**
 * Phase 1 verification utility.
 * Checks Prisma connectivity and the real database constraints inside a rolled-back transaction.
 * Run: node -r dotenv/config scripts/verify-db.mjs
 */
import 'dotenv/config'
import { prisma } from './prisma-client.mjs'

const stamp = Date.now()
const id = (prefix) => `${prefix}-${stamp}`

try {
  await prisma.$connect()
  console.log('PASS: Prisma connected to the configured database')

  await prisma.$transaction(async (tx) => {
    const saldo = await tx.saldo.create({
      data: { code: id('chk-saldo'), name: 'Constraint check fund' },
    })
    const projectA = await tx.project.create({
      data: { saldoId: saldo.id, code: id('chk-pa'), name: 'Constraint check A' },
    })
    const projectB = await tx.project.create({
      data: { saldoId: saldo.id, code: id('chk-pb'), name: 'Constraint check B' },
    })
    const incomeCatalog = await tx.catalog.create({
      data: { projectId: projectA.id, name: 'Income', type: 'INCOME' },
    })
    const expenseCatalog = await tx.catalog.create({
      data: { projectId: projectA.id, name: 'Expense', type: 'EXPENSE' },
    })

    const valid = await tx.transaction.create({
      data: {
        projectId: projectA.id,
        catalogId: incomeCatalog.id,
        type: 'INCOME',
        transactionDate: new Date('2026-01-15T00:00:00Z'),
        amount: '1234567.89',
        description: 'Constraint check',
      },
    })
    console.log(`PASS: valid transaction stored amount as ${valid.amount.toString()}`)

    const withoutCatalog = await tx.transaction.create({
      data: {
        projectId: projectA.id,
        catalogId: null,
        type: 'EXPENSE',
        transactionDate: new Date('2026-01-16T00:00:00Z'),
        amount: '250.00',
        description: 'Optional catalog check',
      },
    })
    console.log(`PASS: transaction without catalog accepted (catalogId=${withoutCatalog.catalogId})`)

    const cases = [
      {
        name: 'cross-project catalog rejected',
        data: {
          projectId: projectB.id,
          catalogId: incomeCatalog.id,
          type: 'INCOME',
          transactionDate: new Date('2026-01-15T00:00:00Z'),
          amount: '1000.00',
          description: 'Should fail: catalog belongs to another project',
        },
      },
      {
        name: 'mismatched catalog type rejected',
        data: {
          projectId: projectA.id,
          catalogId: incomeCatalog.id,
          type: 'EXPENSE',
          transactionDate: new Date('2026-01-15T00:00:00Z'),
          amount: '1000.00',
          description: 'Should fail: INCOME catalog used for EXPENSE',
        },
      },
      {
        name: 'wrong-type catalog rejected',
        data: {
          projectId: projectA.id,
          catalogId: expenseCatalog.id,
          type: 'INCOME',
          transactionDate: new Date('2026-01-15T00:00:00Z'),
          amount: '1000.00',
          description: 'Should fail: EXPENSE catalog used for INCOME',
        },
      },
    ]

    for (const testCase of cases) {
      try {
        await tx.transaction.create({ data: testCase.data })
        throw new Error(`FAILED: ${testCase.name} was accepted by the database`)
      } catch (error) {
        if (String(error.message).startsWith('FAILED:')) throw error
        console.log(`PASS: ${testCase.name}`)
      }
    }

    try {
      await tx.project.delete({ where: { id: projectA.id } })
      throw new Error('FAILED: project with transaction history was deleted')
    } catch (error) {
      if (String(error.message).startsWith('FAILED:')) throw error
      console.log('PASS: project with transaction history cannot be deleted')
    }

    try {
      await tx.catalog.delete({ where: { id: incomeCatalog.id } })
      throw new Error('FAILED: catalog with transaction history was deleted')
    } catch (error) {
      if (String(error.message).startsWith('FAILED:')) throw error
      console.log('PASS: catalog with transaction history cannot be deleted')
    }

    try {
      await tx.saldo.delete({ where: { id: saldo.id } })
      throw new Error('FAILED: saldo with projects was deleted')
    } catch (error) {
      if (String(error.message).startsWith('FAILED:')) throw error
      console.log('PASS: saldo with projects cannot be deleted')
    }

    throw new Error('ROLLBACK_VERIFICATION_DATA')
  })
} catch (error) {
  if (String(error.message) !== 'ROLLBACK_VERIFICATION_DATA') {
    console.error('VERIFICATION FAILED:', error)
    process.exitCode = 1
  }
} finally {
  await prisma.$disconnect()
  console.log('Verification data rolled back; database left unchanged.')
}
