import { expect, test } from '@playwright/test'
import { installSupabaseMock, signInAs } from './helpers/supabaseMock'

const EXISTING_CUSTOMER_ID = '10000000-0000-4000-8000-000000001201'
const KEEP_PHONE_CUSTOMER_ID = '10000000-0000-4000-8000-000000001202'

test.describe('Optional Customer Contact Person & Phone Number', () => {
  test('supports adding and editing customers with optional contact_person and phone across all 6 scenarios', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))

    const mock = await installSupabaseMock(page, {
      customers: [
        {
          id: EXISTING_CUSTOMER_ID,
          customer_code: 'CUST-EDIT-01',
          name: 'Editable Contact Customer',
          contact_person: 'Old Contact Person',
          phone: '9848099999',
          email: 'edit@example.com',
          address: 'Banjara Hills, Hyderabad',
          state: 'Telangana',
          pincode: '500034',
          gst_no: null,
          site_location: 'Banjara Hills',
        },
        {
          id: KEEP_PHONE_CUSTOMER_ID,
          customer_code: 'CUST-KEEP-02',
          name: 'Existing Phone Customer',
          contact_person: 'Ramesh Babu',
          phone: '9000123456',
          email: null,
          address: 'Uppal, Hyderabad',
          state: 'Telangana',
          pincode: '500039',
          gst_no: null,
          site_location: 'Uppal',
        },
      ],
    })

    await signInAs(page, 'admin')
    await page.goto('/admin/customers')

    // Verify Case 6: Existing customer with phone number renders normally
    const keepRow = page.locator('tr', { hasText: 'Existing Phone Customer' })
    await expect(keepRow).toBeVisible()
    await expect(keepRow).toContainText('9000123456')

    // Case 1: Add customer with ONLY Customer Name
    await page.getByRole('button', { name: 'Add Customer', exact: true }).click()
    await page.locator('#name').fill('Name Only Customer')
    await page.locator('form button[type="submit"]').click()
    await expect(page.locator('tr', { hasText: 'Name Only Customer' })).toBeVisible()
    const c1 = mock.tables.customers.find((c) => c.name === 'Name Only Customer')
    expect(c1?.contact_person).toBeNull()
    expect(c1?.phone).toBeNull()

    // Case 2: Add customer with Name and Address, no Contact Person or Phone
    await page.getByRole('button', { name: 'Add Customer', exact: true }).click()
    await page.locator('#name').fill('Name And Address Customer')
    await page.locator('#address').fill('Plot 22, Nacharam, Hyderabad')
    await page.locator('form button[type="submit"]').click()
    await expect(page.locator('tr', { hasText: 'Name And Address Customer' })).toBeVisible()
    const c2 = mock.tables.customers.find((c) => c.name === 'Name And Address Customer')
    expect(c2?.address).toBe('Plot 22, Nacharam, Hyderabad')
    expect(c2?.contact_person).toBeNull()
    expect(c2?.phone).toBeNull()

    // Case 3: Add customer with Contact Person, no Phone
    await page.getByRole('button', { name: 'Add Customer', exact: true }).click()
    await page.locator('#name').fill('Contact Only Customer')
    await page.locator('#contact_person').fill('Suresh Reddy')
    await page.locator('form button[type="submit"]').click()
    await expect(page.locator('tr', { hasText: 'Contact Only Customer' })).toBeVisible()
    const c3 = mock.tables.customers.find((c) => c.name === 'Contact Only Customer')
    expect(c3?.contact_person).toBe('Suresh Reddy')
    expect(c3?.phone).toBeNull()

    // Case 4: Add customer with Phone, no Contact Person
    await page.getByRole('button', { name: 'Add Customer', exact: true }).click()
    await page.locator('#name').fill('Phone Only Customer')
    await page.locator('#phone').fill('9988776655')
    await page.locator('form button[type="submit"]').click()
    await expect(page.locator('tr', { hasText: 'Phone Only Customer' })).toBeVisible()
    const c4 = mock.tables.customers.find((c) => c.name === 'Phone Only Customer')
    expect(c4?.contact_person).toBeNull()
    expect(c4?.phone).toBe('9988776655')

    // Case 5: Edit existing customer and clear Contact Person and Phone
    const editRow = page.locator('tr', { hasText: 'Editable Contact Customer' })
    await expect(editRow).toBeVisible()
    await editRow.getByRole('button', { name: 'Edit', exact: true }).click()
    await expect(page.locator('#contact_person')).toHaveValue('Old Contact Person')
    await expect(page.locator('#phone')).toHaveValue('9848099999')
    await page.locator('#contact_person').fill('')
    await page.locator('#phone').fill('')
    await page.locator('form button[type="submit"]').click()

    await expect(page.getByRole('heading', { name: 'Edit Customer' })).toBeHidden()
    const edited = mock.tables.customers.find((c) => c.id === EXISTING_CUSTOMER_ID)
    expect(edited?.contact_person).toBeNull()
    expect(edited?.phone).toBeNull()

    // Re-verify existing customer with phone still intact
    await expect(keepRow).toContainText('9000123456')

    expect(consoleErrors).toEqual([])
    expect(pageErrors).toEqual([])
  })
})
