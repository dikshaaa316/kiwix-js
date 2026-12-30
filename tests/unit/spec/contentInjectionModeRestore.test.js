/* global describe, it */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Script, createContext } from 'node:vm';

const appSource = readFileSync(new URL('../../../www/js/app.js', import.meta.url), 'utf8');
const applyMatch = appSource.match(/^function applyContentInjectionMode \([\s\S]*?^\}/m);
const restoreMatch = appSource.match(/^function restoreContentInjectionModeFromSettings \([\s\S]*?^\}/m);
if (!applyMatch || !restoreMatch) {
    throw new Error('Could not locate content injection mode helpers in www/js/app.js');
}

describe('ServiceWorkerLocal mode normalization in archiveReadyCallback', function () {
    function setupHarness (storedMode, initialParams) {
        const radios = {
            serviceworkerModeRadio: { checked: false },
            serviceworkerLocalModeRadio: { checked: false }
        };
        const ctx = createContext({
            params: Object.assign({
                contentInjectionMode: 'jquery',
                serviceWorkerLocal: false
            }, initialParams),
            settingsStore: {
                getItem: function (key) {
                    return key === 'contentInjectionMode' ? storedMode : null;
                }
            },
            document: {
                getElementById: function (id) {
                    return radios[id];
                }
            }
        });
        new Script(applyMatch[0] + '\n' + restoreMatch[0]).runInContext(ctx);
        return { ctx: ctx, radios: radios };
    }

    it('normalizes serviceworkerlocal to contentInjectionMode="serviceworker" with serviceWorkerLocal=true', function () {
        const { ctx, radios } = setupHarness('serviceworkerlocal');
        ctx.restoreContentInjectionModeFromSettings();
        assert.equal(ctx.params.contentInjectionMode, 'serviceworker');
        assert.equal(ctx.params.serviceWorkerLocal, true);
        assert.equal(radios.serviceworkerLocalModeRadio.checked, true);
        assert.equal(radios.serviceworkerModeRadio.checked, false);
    });

    it('resets stale serviceWorkerLocal=true when stored mode is serviceworker', function () {
        const { ctx, radios } = setupHarness('serviceworker', {
            contentInjectionMode: 'jquery',
            serviceWorkerLocal: true
        });
        ctx.restoreContentInjectionModeFromSettings();
        assert.equal(ctx.params.contentInjectionMode, 'serviceworker');
        assert.equal(ctx.params.serviceWorkerLocal, false);
        assert.equal(radios.serviceworkerModeRadio.checked, true);
        assert.equal(radios.serviceworkerLocalModeRadio.checked, false);
    });

    it('preserves jquery mode when stored contentInjectionMode is missing or jquery', function () {
        const missing = setupHarness(null, { contentInjectionMode: 'jquery', serviceWorkerLocal: true });
        missing.ctx.restoreContentInjectionModeFromSettings();
        assert.equal(missing.ctx.params.contentInjectionMode, 'jquery');
        assert.equal(missing.ctx.params.serviceWorkerLocal, false);

        const jquery = setupHarness('jquery', { contentInjectionMode: 'jquery', serviceWorkerLocal: true });
        jquery.ctx.restoreContentInjectionModeFromSettings();
        assert.equal(jquery.ctx.params.contentInjectionMode, 'jquery');
        assert.equal(jquery.ctx.params.serviceWorkerLocal, false);
    });
});
