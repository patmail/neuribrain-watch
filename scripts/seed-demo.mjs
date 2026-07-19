import { config } from '../src/config.mjs';
import { openDatabase } from '../src/database.mjs';
import { seedDemoData } from './seed-demo-lib.mjs';

const database = openDatabase(config.databasePath);
console.log(`${seedDemoData(database)} evenements de demonstration ajoutes`);
database.close();
