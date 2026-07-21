#!/usr/bin/env node
import path from 'node:path';
import { openDatabase } from '../src/database.mjs';
import { createLocalAuth } from '../src/local-auth.mjs';

function usage() {
  console.log(`Usage: neuribrain-watch-access <commande> [options]

Commandes:
  status                       Etat de WATCH, URL et appareils connectes
  connect [--expires-minutes]  Etat complet et nouveau code pour un appareil
  pair [--expires-minutes 15]  Genere uniquement un code a usage unique
  sessions                     Liste les appareils connus
  revoke ID                    Revoque une session (ID complet ou prefixe unique)
  revoke-all                   Deconnecte tous les appareils

Options:
  --db CHEMIN                  Base SQLite WATCH
  --json                       Sortie JSON pour l'installeur`);
}

function applicationStatus(auth) {
  const sessions = auth.listSessions();
  return {
    service: process.env.WATCH_SERVICE_STATE || 'inconnu',
    collector: process.env.WATCH_COLLECTOR_STATE || 'inconnu',
    webServer: process.env.WATCH_WEB_SERVER || 'inconnu',
    webServerState: process.env.WATCH_WEB_SERVER_STATE || 'inconnu',
    dashboardUrl: process.env.WATCH_DASHBOARD_URL || null,
    pairing: auth.pairingStatus(),
    activeSessions: sessions.filter((item) => !item.revoked_at && item.expires_at > Date.now()).length
  };
}

function printStatus(result) {
  console.log('\nNeuribrain WATCH - etat du serveur');
  console.log(`  Service WATCH     : ${result.service}`);
  console.log(`  Collecteur        : ${result.collector}`);
  console.log(`  Serveur web       : ${result.webServer} (${result.webServerState})`);
  console.log(`  Dashboard         : ${result.dashboardUrl || 'URL non publiee'}`);
  console.log(`  Appareils actifs  : ${result.activeSessions}`);
  console.log(`  Code en attente   : ${result.pairing.available ? `oui, ${result.pairing.attemptsRemaining} essai(s) restant(s)` : 'non'}`);
}

function printPairing(result) {
  console.log('\nNouvel appairage');
  if (process.env.WATCH_DASHBOARD_URL) console.log(`  Ouvrez            : ${process.env.WATCH_DASHBOARD_URL}`);
  console.log(`  Code temporaire   : ${result.code}`);
  console.log(`  Expire a          : ${new Date(result.expiresAt).toLocaleString('fr-FR')}`);
  console.log('  Usage             : une seule connexion, 5 tentatives maximum\n');
}

let databasePath = process.env.OBSERVATORY_DB_PATH || '/var/lib/neuribrain/watch/watch.sqlite';
let jsonOutput = false;
let expiresMinutes = 15;
const positional = [];
for (let index = 2; index < process.argv.length; index += 1) {
  const value = process.argv[index];
  if (value === '--db') databasePath = process.argv[++index] || '';
  else if (value === '--json') jsonOutput = true;
  else if (value === '--expires-minutes') expiresMinutes = Number.parseInt(process.argv[++index] || '', 10);
  else if (value === '--help' || value === '-h') { usage(); process.exit(0); }
  else positional.push(value);
}
if (!path.isAbsolute(databasePath)) throw new Error('--db doit etre un chemin absolu');
const command = positional[0];
if (!command) { usage(); process.exit(2); }

const database = openDatabase(databasePath);
const auth = createLocalAuth(database);
try {
  auth.purge();
  if (command === 'status') {
    const result = applicationStatus(auth);
    if (jsonOutput) console.log(JSON.stringify(result)); else printStatus(result);
  } else if (command === 'connect') {
    const result = { ...applicationStatus(auth), pairingCode: auth.issuePairingCode(expiresMinutes) };
    if (jsonOutput) console.log(JSON.stringify(result));
    else { printStatus({ ...result, pairing: auth.pairingStatus() }); printPairing(result.pairingCode); }
  } else if (command === 'pair') {
    const result = auth.issuePairingCode(expiresMinutes);
    if (jsonOutput) console.log(JSON.stringify(result)); else printPairing(result);
  } else if (command === 'sessions') {
    const sessions = auth.listSessions();
    if (jsonOutput) console.log(JSON.stringify(sessions));
    else if (!sessions.length) console.log('Aucun appareil enregistre.');
    else {
      console.log('ID           ETAT      MEMORISE  DERNIERE ACTIVITE       APPAREIL');
      for (const item of sessions) {
        const state = item.revoked_at ? 'revoque' : item.expires_at <= Date.now() ? 'expire' : 'actif';
        console.log(`${item.id.slice(0, 12).padEnd(12)} ${state.padEnd(9)} ${item.remembered ? 'oui' : 'non'}       ${new Date(item.last_seen_at).toLocaleString('fr-FR').padEnd(23)} ${item.user_agent || 'inconnu'}`);
      }
    }
  } else if (command === 'revoke') {
    const id = positional[1];
    if (!id || id.length < 6) throw new Error('Indiquez au moins 6 caracteres de l ID de session');
    const count = auth.revokeById(id);
    if (count !== 1) throw new Error('Session introuvable ou prefixe ambigu');
    console.log(jsonOutput ? JSON.stringify({ revoked: count }) : 'Appareil deconnecte.');
  } else if (command === 'revoke-all') {
    const count = auth.revokeAll();
    console.log(jsonOutput ? JSON.stringify({ revoked: count }) : `${count} appareil(s) deconnecte(s).`);
  } else { usage(); process.exitCode = 2; }
} finally { database.close(); }
