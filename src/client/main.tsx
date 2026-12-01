import { registerAssetCache } from './assets/register-cache.js';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { DeploymentNotice } from './DeploymentNotice.js';
import './ui-theme.css';
import './styles.css';
import './immersive.css';
import './community.css';
import './home-entry.css';
import './character-cards.css';
import './race-ui.css';
import './results-panel.css';
import './room-config.css';
import './track-preview.css';

void registerAssetCache();

createRoot(document.getElementById('root')!).render(<React.StrictMode><DeploymentNotice /><App /></React.StrictMode>);
