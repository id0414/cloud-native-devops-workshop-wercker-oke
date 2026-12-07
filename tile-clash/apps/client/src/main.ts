import './styles.css';
import { App } from './app/App';
import { createPlatform } from './platform';

// iOS Safari: 더블탭 확대/핀치 방지
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

new App(document.getElementById('app')!, createPlatform());
