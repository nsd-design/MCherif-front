import { Outlet } from 'react-router-dom'
import styles from './AppLayout.module.css'
import { Sidebar } from '../../components/Sidebar'
import { AudioPlayer } from '../../components/AudioPlayer'

/**
 * Coquille de l'admin : sidebar fixe + colonne de contenu (top bar + page),
 * et lecteur audio global en pied, partagé par toutes les pages.
 */
export function AppLayout() {
  return (
    <div className={styles.shell}>
      <Sidebar />
      <div className={styles.main}>
        <div className={styles.content}>
          <Outlet />
        </div>
        <AudioPlayer />
      </div>
    </div>
  )
}
