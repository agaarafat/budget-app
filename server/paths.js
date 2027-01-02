// Where the data is kept: the data folder of the app, or HB_DATA_DIR for the installed Windows version,
// which keeps it apart from the program so that updating or uninstalling never touches it.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = process.env.HB_DATA_DIR
  ? path.resolve(process.env.HB_DATA_DIR)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
