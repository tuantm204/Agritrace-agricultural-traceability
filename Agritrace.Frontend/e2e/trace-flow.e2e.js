import { test, expect } from '@playwright/test'

const email = process.env.E2E_EMAIL || 'qa.admin@agritrace.test'
const password = process.env.QA_SECRET

test('đăng nhập → tạo lô → tra cứu công khai', async ({ page, browser }) => {
  test.skip(!password, 'Cần biến môi trường QA_SECRET')

  await page.goto('/login')
  await page.getByPlaceholder('Email').fill(email)
  await page.getByPlaceholder('Mật khẩu').fill(password)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).not.toHaveURL(/\/login/)

  await page.goto('/batches')
  await page.getByRole('button', { name: 'Tạo lô mới' }).click()
  const modal = page.locator('.ant-modal').filter({ hasText: 'Tạo lô hàng' })
  await modal.getByLabel('Sản phẩm').click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().click()
  await modal.getByLabel('Số lượng ban đầu').fill('12.5')

  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/batches') && r.request().method() === 'POST'),
    modal.locator('.ant-modal-footer .ant-btn-primary').click(),
  ])
  expect(res.status()).toBe(201)
  const { result } = await res.json()
  expect(result.batchCode).toBeTruthy()
  await expect(modal).toBeHidden()

  const anon = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  const pub = await anon.newPage()
  await pub.goto(`/trace/${result.batchId}`)
  await expect(pub.getByText(result.batchCode).first()).toBeVisible()
  await expect(pub.getByText('Hành trình sản phẩm')).toBeVisible()
  await anon.close()
})
