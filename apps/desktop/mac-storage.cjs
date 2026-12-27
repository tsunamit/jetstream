const {spawnSync} = require('node:child_process');
const {createCipheriv, createDecipheriv, randomBytes} = require('node:crypto');

const service = 'Jetstream Storage Key';
const prefix = Buffer.from('jetstream1:');
const missing = 44;

// Reads go through Apple's security tool because macOS ties an ad-hoc app's Keychain approval to one exact build.
function macStorage({account, legacy, run = spawnSync}) {
  const security = (args, input) => run('/usr/bin/security', args, {input, encoding:'utf8', timeout:60000});
  const find = () => {
    const result = security(['find-generic-password', '-a', account, '-s', service, '-w']);
    if (result.status === missing) return null;
    const value = result.status === 0 ? result.stdout.trim() : '';
    if (!/^[a-f0-9]{64}$/.test(value)) throw Error('Could not read the Keychain storage key.');
    return Buffer.from(value, 'hex');
  };
  const create = () => {
    // Commands go through stdin so the key never appears in the process list.
    security(['-i'], `add-generic-password -a "${account}" -s "${service}" -w ${randomBytes(32).toString('hex')}\n`);
    const key = find();
    if (!key) throw Error('Could not create the Keychain storage key.');
    return key;
  };
  const outdated = bytes => !bytes.subarray(0, prefix.length).equals(prefix);
  return {
    // Electron's own check reads its Keychain item, which can prompt.
    isEncryptionAvailable: () => true,
    outdated,
    encryptString(text) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', find() ?? create(), iv);
      const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Buffer.concat([prefix, iv, cipher.getAuthTag(), body]);
    },
    decryptString(bytes) {
      if (outdated(bytes)) return legacy.decryptString(bytes);
      const key = find();
      if (!key) throw Error('The Keychain storage key is missing.');
      const data = bytes.subarray(prefix.length);
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), {authTagLength:16});
      decipher.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
    }
  };
}

module.exports = {macStorage};
