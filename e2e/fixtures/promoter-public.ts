import type { Page } from '@playwright/test';

export function promoterPublic(page: Page, value: { name: string; can_sell: boolean } | null, status = 200) {
  return page.route(/rpc\/promoter_public/, (route) => route.fulfill({
    status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(value),
  }));
}
