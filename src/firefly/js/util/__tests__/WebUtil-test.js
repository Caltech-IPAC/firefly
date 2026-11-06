/*eslint-env node, mocha */

// to run: from firefly/src/firefly
// node ../../node_modules/mocha/bin/mocha js/util/expr/__test__/*test.js --compilers js:babel-core/register --requires ignore-styles

import {encodeUrl, encodeUrlString, getSizeAsString, GIG, K, MEG} from '../WebUtil.js';

describe('A test suite for WebUtil.js', () => {

    /* run before every test-case*/
    beforeEach(() => {
        }
    );
    /* run after every test-case*/
    afterEach(() => {

        }
    );

    test('encodeUrlString', () => {
        // use baseUrl for relative link
        expect(encodeUrlString('/relative-path/ref', 'http://localhost:8080'))
                        .toBe('http://localhost:8080/relative-path/ref');
        // ignore baseUrl if full url is given
        expect(encodeUrlString('http://acme.org/relative-path/ref', 'http://localhost'))
                        .toBe('http://acme.org/relative-path/ref');
        // encode path component
        expect(encodeUrlString('http://acme.org/relative path/ref'))
                        .toBe('http://acme.org/relative%20path/ref');
        // ignore path segment parameters
        expect(encodeUrlString('http://acme.org/relative path;id=42/ref'))
                        .toBe('http://acme.org/relative%20path;id=42/ref');
        // encode parameters
        expect(encodeUrlString('http://acme.org/relative-path/ref?redirectA=http://acme.org/path a/&redirectB=/path b/'))
                        .toBe('http://acme.org/relative-path/ref?redirectA=http%3A%2F%2Facme.org%2Fpath+a%2F&redirectB=%2Fpath+b%2F');
        // encode '=' in param value
        const encoded = encodeUrlString('http://acme.org/relative-path/ref?a=key=123');
        expect(encoded).toBe('http://acme.org/relative-path/ref?a=key%3D123');
        const enUrl = new URL(encoded);
        expect(enUrl.searchParams.get('a')).toBe('key=123');
        // encode hash
        expect(encodeUrlString( 'http://acme.org/relative-path/ref#key=123'))
            .toBe('http://acme.org/relative-path/ref#key%3D123');
        expect(encodeUrlString( 'http://acme.org/relative-path/ref#ID'))
            .toBe('http://acme.org/relative-path/ref#ID');

        // identify encoded URL and avoid re-encoding it.
        const first = encodeUrlString('http://acme.org/relative path/ref?a=key=123');
        const again = encodeUrlString(first);
        expect(first).toBe(again);
    });

    test('getSizeAsString: kilobytes, megabytes to a tenth, gigabytes to a hundredth', () => {
        expect(getSizeAsString(539277)).toBe('527K');
        expect(getSizeAsString(1248497280)).toBe('1190.7M'); // 1190.67 MB
        expect(getSizeAsString(5.96 * MEG)).toBe('6.0M');
        expect(getSizeAsString(2.05 * GIG)).toBe('2.05G');
        expect(getSizeAsString(String(3 * GIG))).toBe('3.00G'); // table meta sizes can be strings
        expect(getSizeAsString(K / 2)).toBe('1K');
        expect(getSizeAsString(0)).toBe('');
    });

    test('getSizeAsString: edge cases', () => {
        expect(getSizeAsString(100)).toBe('1K');            // under 512 bytes is not 0K
        expect(getSizeAsString(MEG - 1)).toBe('1.0M');      // rounds up to a meg, not 1024K
        expect(getSizeAsString(-5)).toBe('');
        expect(getSizeAsString('abc')).toBe('');
        expect(getSizeAsString(Infinity)).toBe('');
        expect(getSizeAsString('0')).toBe('');
    });
});
