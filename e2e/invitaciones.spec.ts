import { test, expect } from '@playwright/test';
import { install, login } from './mock';

const cors = { 'access-control-allow-origin': '*' };

test.describe('Gestión de invitaciones del equipo en el panel Owner', () => {
  test('dueño ve la lista de invitaciones pendientes con su estado, fecha y botones de acción', async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 20 });

    const mockInvitations = [
      {
        id: 'inv-1111-1111',
        event_id: 'd7138412-78d0-4091-831a-7864c674dc00',
        email: 'nuevapublica@example.com',
        name: 'Camila Pública',
        role: 'rrpp',
        created_at: new Date(Date.now() - 3600000).toISOString(),
        accepted_at: null,
        revoked_at: null,
      },
    ];

    await page.route(/rest\/v1\/event_invitations/, (r) => {
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify(mockInvitations),
      });
    });

    await page.goto('/panel/usuarios');
    await expect(page.locator('main#contenido h1')).toContainText('Accesos del equipo');
    const pendingSection = page.locator('section').filter({ hasText: 'Esperando que se registren' });
    await expect(pendingSection.getByText('Camila Pública')).toBeVisible();
    await expect(pendingSection.getByText('Pendiente de registro')).toBeVisible();
    await expect(pendingSection.getByText('Pública', { exact: true })).toBeVisible();
    await expect(pendingSection.getByRole('button', { name: 'Reenviar invitación' })).toBeVisible();
    await expect(pendingSection.getByRole('button', { name: 'Cancelar invitación' })).toBeVisible();
  });

  test('dueño invita a persona sin cuenta: encola invitación y muestra mensaje', async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 20 });

    let invitedBody: Record<string, unknown> | null = null;
    await page.route(/rest\/v1\/event_invitations/, async (r) => {
      if (r.request().method() === 'POST') {
        invitedBody = JSON.parse(r.request().postData() || '{}');
        return r.fulfill({
          status: 201,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify([{ id: 'inv-new-999', ...invitedBody, accepted_at: null }]),
        });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
    });

    await page.goto('/panel/usuarios');
    await page.locator('#us-email').fill('valen@example.com');
    await page.locator('#us-name').fill('Valen RRPP');
    await page.getByRole('button', { name: 'Dar acceso' }).click();

    await expect.poll(() => invitedBody).toMatchObject({
      email: 'valen@example.com',
      name: 'Valen RRPP',
      role: 'rrpp',
    });
    await expect(page.getByText('Invitación creada. Le mandamos el mail a valen@example.com.')).toBeVisible();
  });

  test('dueño invita a persona con cuenta existente: asigna rol y encola aviso', async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 20 });

    let invitedBody: Record<string, unknown> | null = null;
    await page.route(/rest\/v1\/event_invitations/, async (r) => {
      if (r.request().method() === 'POST') {
        invitedBody = JSON.parse(r.request().postData() || '{}');
        return r.fulfill({
          status: 201,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify([{ id: 'inv-exist-888', ...invitedBody, accepted_at: new Date().toISOString() }]),
        });
      }
      if (invitedBody) {
        return r.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: cors,
          body: JSON.stringify([{ id: 'inv-exist-888', ...invitedBody, accepted_at: new Date().toISOString() }]),
        });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: '[]' });
    });

    await page.goto('/panel/usuarios');
    await page.locator('#us-email').fill('lucia@example.com');
    await page.getByRole('button', { name: 'Dar acceso' }).click();

    await expect.poll(() => invitedBody).toMatchObject({
      email: 'lucia@example.com',
      role: 'rrpp',
    });
    await expect(page.getByText('Acceso asignado. Le mandamos un mail de aviso a lucia@example.com.')).toBeVisible();
  });

  test('reenvío de invitación con cooldown bloquea repeticiones', async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 20 });

    const mockInvitations = [
      {
        id: 'inv-cd-123',
        event_id: 'd7138412-78d0-4091-831a-7864c674dc00',
        email: 'agustin@example.com',
        name: 'Agustín Barra',
        role: 'barra',
        created_at: new Date(Date.now() - 600000).toISOString(),
        accepted_at: null,
        revoked_at: null,
      },
    ];

    let resendCalls = 0;
    await page.route(/rpc\/owner_resend_team_invitation/, (r) => {
      resendCalls++;
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify({ ok: true, email: 'agustin@example.com', role: 'barra' }),
      });
    });

    await page.route(/rest\/v1\/event_invitations/, (r) => {
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify(mockInvitations),
      });
    });

    await page.goto('/panel/usuarios');
    const resendBtn = page.getByRole('button', { name: 'Reenviar invitación' });
    await expect(resendBtn).toBeVisible();
    await resendBtn.click();

    await expect.poll(() => resendCalls).toBe(1);
    await expect(page.getByText(/Le mandamos de nuevo el mail a agustin@example.com/i)).toBeVisible();
    // After resend, button enters cooldown state: 'Reenviado' and disabled
    await expect(page.getByRole('button', { name: 'Reenviado' })).toBeDisabled();
  });

  test('cancelación de invitación pendiente requiere confirmación y elimina la fila', async ({ page, context }) => {
    await login(context, 'owner');
    await install(page, { persona: 'owner', latency: 20 });

    const mockInvitations = [
      {
        id: 'inv-del-456',
        event_id: 'd7138412-78d0-4091-831a-7864c674dc00',
        email: 'cancela@example.com',
        name: 'Invitado Cancelar',
        role: 'puerta',
        created_at: new Date(Date.now() - 3600000).toISOString(),
        accepted_at: null,
        revoked_at: null,
      },
    ];

    // Ya no hay DELETE directo: se cancela con la función auditada owner_cancel_invitation.
    let deleted = false;
    let directDelete = false;
    await page.route(/rpc\/owner_cancel_invitation$/, (r) => {
      if (r.request().method() === 'POST') { expect(r.request().postDataJSON()).toEqual({ p_invitation: 'inv-del-456' }); deleted = true; }
      return r.fulfill({ status: r.request().method() === 'OPTIONS' ? 204 : 200, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, contentType: 'application/json', body: 'null' });
    });
    await page.route(/rest\/v1\/event_invitations/, (r) => {
      if (r.request().method() === 'DELETE') directDelete = true;
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: cors,
        body: JSON.stringify(deleted ? [] : mockInvitations),
      });
    });

    await page.goto('/panel/usuarios');
    await page.getByRole('button', { name: 'Cancelar invitación' }).click();
    await page.getByRole('button', { name: '¿Cancelar invitación?' }).click();

    await expect.poll(() => deleted).toBe(true);
    await expect(page.getByText(/Invitación cancelada/i)).toBeVisible();
    expect(directDelete).toBe(false);
  });
});
