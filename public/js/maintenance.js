import { $, loadSite } from './dom.js';

const site = await loadSite();
if (site.maintenance) $('#message').textContent = site.maintenance_message;
else location.reload();
