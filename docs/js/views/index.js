// Registrul paginilor: ordinea de aici e ordinea din meniu (prima e pagina de start).
import bord from './bord.js';
import charts from './charts.js';
import dashboard from './dashboard.js';
import dtc from './dtc.js';
import firmware from './firmware.js';
import help from './help.js';
import info from './info.js';
import lab from './lab.js';
import learn from './learn.js';
import live from './live.js';
import log from './log.js';
import moto from './moto.js';
import settings from './settings.js';

export const VIEWS = [bord, dashboard, live, charts, dtc, moto, learn, info, log, lab, firmware, help, settings];
