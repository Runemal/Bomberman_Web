import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

import {
  cacheControlFor, contentTypeFor, resolveStaticPath,
} from '../frontend-server.js';

test('hashed assets receive immutable caching while HTML is revalidated', () => {
  assert.equal(
    cacheControlFor('/assets/index-ABC123.js'),
    'public, max-age=31536000, immutable',
  );
  assert.equal(cacheControlFor('/index.html'), 'no-cache');
  assert.equal(contentTypeFor('/tmp/app.js'), 'text/javascript; charset=utf-8');
});

test('static path resolution blocks traversal outside dist', () => {
  const dist = resolve('/tmp/example-dist');
  assert.equal(resolveStaticPath('/', dist), resolve(dist, 'index.html'));
  assert.equal(resolveStaticPath('/assets/app.js', dist), resolve(dist, 'assets/app.js'));
  assert.equal(resolveStaticPath('/../../etc/passwd', dist), null);
});
