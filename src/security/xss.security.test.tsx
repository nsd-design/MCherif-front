/*
 * XSS : tout contenu venant du serveur (titres saisis par d'autres admins,
 * messages d'erreur) est rendu comme du TEXTE, jamais interprété en HTML.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { render } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '../test/msw/server'
import { renderWithProviders } from '../test/renderWithProviders'
import { XSS_PAYLOADS } from '../test/fixtures'
import { PrayersListPage } from '../pages/prayers/PrayersListPage'
import { ErrorState } from '../components/ErrorState'
import { ApiError } from '../api/http'

declare global {
  interface Window {
    __xss?: number
  }
}

afterEach(() => {
  delete window.__xss
})

/** Aucun élément actif injecté, aucun attribut on* ni URL javascript:. */
function expectNoActiveContent(root: HTMLElement) {
  expect(root.querySelector('script, iframe, object, embed')).toBeNull()
  expect(root.querySelector('img[src="x"], svg[onload]')).toBeNull()
  for (const el of Array.from(root.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.name.startsWith('on'), `${el.tagName} porte ${attr.name}`).toBe(false)
      expect(attr.value.trim().toLowerCase().startsWith('javascript:')).toBe(false)
    }
  }
  expect(window.__xss).toBeUndefined()
}

describe('XSS stocké — catalogue des prêches', () => {
  it('affiche les titres malveillants comme du texte brut', async () => {
    server.use(
      http.get('/api/v1/admin/prayers', () =>
        HttpResponse.json({
          content: XSS_PAYLOADS.map((title, i) => ({
            id: `p${i}`,
            title,
            status: 'PUBLISHED',
            access: 'FREE',
            durationSeconds: 60,
          })),
          page: 0,
          size: 20,
          totalElements: XSS_PAYLOADS.length,
          totalPages: 1,
        }),
      ),
    )
    const { container } = renderWithProviders(<PrayersListPage />, { route: '/preches' })

    for (const payload of XSS_PAYLOADS) {
      expect(await screen.findByText(payload)).toBeInTheDocument()
    }
    expectNoActiveContent(container)
  })
})

describe('XSS réfléchi — messages d’erreur', () => {
  it.each(XSS_PAYLOADS)('n’affiche jamais le detail serveur « %s »', (payload) => {
    const error = new ApiError({ status: 500, code: 'internal', detail: payload, title: payload })
    const { container } = render(<ErrorState error={error} />)
    expect(container.textContent).not.toContain(payload)
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue')
    expectNoActiveContent(container)
  })

  it('un code inconnu (éventuellement forgé) retombe sur le message générique', () => {
    const payload = XSS_PAYLOADS[0]
    const { container } = render(<ErrorState error={new ApiError({ status: 400, code: payload })} />)
    expect(container.textContent).not.toContain(payload)
    expectNoActiveContent(container)
  })
})
