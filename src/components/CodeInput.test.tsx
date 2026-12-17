import { describe, expect, it } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CodeInput } from './CodeInput'

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <CodeInput label="Code de vérification" value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  )
}

const cells = () => screen.getAllByRole('textbox')
const value = () => screen.getByTestId('value').textContent

describe('CodeInput', () => {
  it('affiche une case par chiffre, regroupées sous le libellé', () => {
    render(<Harness />)
    expect(cells()).toHaveLength(6)
    expect(screen.getByRole('group', { name: 'Code de vérification' })).toBeInTheDocument()
    expect(screen.getByLabelText('Chiffre 3 sur 6')).toBeInTheDocument()
  })

  it('avance automatiquement à la case suivante et ignore les non-chiffres', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(cells()[0])
    await user.keyboard('1a2b3')
    expect(value()).toBe('123')
    expect(cells()[3]).toHaveFocus()
  })

  it('retour arrière sur une case vide efface le chiffre précédent', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(cells()[0])
    await user.keyboard('123')
    await user.keyboard('{Backspace}')
    expect(value()).toBe('12')
    expect(cells()[2]).toHaveFocus()
  })

  it('répartit un code collé sur toutes les cases', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(cells()[0])
    await user.paste(' 654 321 ')
    expect(value()).toBe('654321')
    expect(cells().map((c) => (c as HTMLInputElement).value)).toEqual(['6', '5', '4', '3', '2', '1'])
  })

  it('ne dépasse jamais la longueur du code', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(cells()[0])
    await user.paste('12345678')
    expect(value()).toBe('123456')
  })
})
