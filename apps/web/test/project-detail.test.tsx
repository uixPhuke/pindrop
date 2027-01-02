import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { projectViewSchema } from '@pindrop/shared';
import { ProjectDetail } from '../components/ProjectDetail';
import { cspExample, embedSnippet } from '../lib/embedSnippet';

const project = projectViewSchema.parse({
  id: 'aaaaaaaaaaaaaaaaaaaaaaaa', name: 'Client staging', siteUrl: 'https://staging.example.com/',
  allowedDomains: ['https://staging.example.com'], publicKey: 'pk_example', openPinCount: 0,
  archivedAt: null, lastWidgetSeenAt: null,
  createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
});

test('embed snippet includes only the public origin and project key', () => {
  assert.equal(embedSnippet('https://feedback.example.com', project), '<script async src="https://feedback.example.com/widget.js" data-pindrop-key="pk_example"></script>');
  assert.equal(cspExample('https://feedback.example.com'), "script-src 'self' https://feedback.example.com;\nconnect-src 'self' https://feedback.example.com;");
  assert.throws(() => embedSnippet('https://feedback.example.com', { publicKey: 'bad" onload="x' }));
});

test('setup state depends on successful widget contact and archive state is visible', () => {
  const waiting = renderToStaticMarkup(<ProjectDetail initialProject={project} appOrigin="https://feedback.example.com" />);
  assert.match(waiting, /Awaiting widget connection/);
  assert.match(waiting, /Not connected yet/);
  assert.doesNotMatch(waiting, /Widget connected/);
  const connected = renderToStaticMarkup(<ProjectDetail initialProject={{ ...project, lastWidgetSeenAt: '2027-01-01T10:30:00.000Z' }} appOrigin="https://feedback.example.com" />);
  assert.match(connected, /Widget connected/);
  assert.match(connected, /2027-01-01 10:30 UTC/);
  const archived = renderToStaticMarkup(<ProjectDetail initialProject={{ ...project, archivedAt: '2027-01-01T11:00:00.000Z' }} appOrigin="https://feedback.example.com" />);
  assert.match(archived, /Archived/);
  assert.match(archived, /Restore project/);
});
