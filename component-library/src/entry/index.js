// Package root. Safe to import on a host app's server: nothing imported statically from here needs a browser.
import {lazyComponent} from './FireflyProvider.jsx';
import {lazyFunction} from './load.js';

export {FireflyProvider, useFirefly} from './FireflyProvider.jsx';
export {initFirefly} from './load.js';

// ─── Inputs ──────────────────────────────────────────────────────────────────

export const FieldGroup                  = lazyComponent('FieldGroup',                  (ff) => ff.FieldGroup, 'none');
export const ForceFieldGroupValid        = lazyComponent('ForceFieldGroupValid',        (ff) => ff.ForceFieldGroupValid, 'none');
export const InputField                  = lazyComponent('InputField',                  (ff) => ff.InputField);
export const InputFieldActOn             = lazyComponent('InputFieldActOn',             (ff) => ff.InputFieldActOn);
export const RequiredFieldMsg            = lazyComponent('RequiredFieldMsg',            (ff) => ff.RequiredFieldMsg);
export const InputFieldView              = lazyComponent('InputFieldView',              (ff) => ff.InputFieldView);
export const InputAreaFieldView          = lazyComponent('InputAreaFieldView',          (ff) => ff.InputAreaFieldView);
export const ValidationField             = lazyComponent('ValidationField',             (ff) => ff.ValidationField);
export const ListBoxInputField           = lazyComponent('ListBoxInputField',           (ff) => ff.ListBoxInputField);
export const ListBoxInputFieldView       = lazyComponent('ListBoxInputFieldView',       (ff) => ff.ListBoxInputFieldView);
export const CheckboxGroupInputFieldView = lazyComponent('CheckboxGroupInputFieldView', (ff) => ff.CheckboxGroupInputFieldView);
export const RadioGroupInputFieldView    = lazyComponent('RadioGroupInputFieldView',    (ff) => ff.RadioGroupInputFieldView);
export const SwitchInputFieldView        = lazyComponent('SwitchInputFieldView',        (ff) => ff.SwitchInputFieldView);
export const AutoCompleteInput           = lazyComponent('AutoCompleteInput',           (ff) => ff.AutoCompleteInput);
export const AutoCompleteInputView       = lazyComponent('AutoCompleteInputView',       (ff) => ff.AutoCompleteInputView);
export const TargetPanel                 = lazyComponent('TargetPanel',                 (ff) => ff.TargetPanel);

// ─── Functions ───────────────────────────────────────────────────────────────
// The validators need no running Firefly: they can be called anywhere, also during render and on a server.

export {emailValidator, urlValidator, intValidator, floatValidator, dateValidator, textValidator, NotBlank}
    from 'firefly/util/Validate.js';

// These need a running Firefly, and throw until it has started.
export const validateFieldGroup   = lazyFunction('validateFieldGroup',   (ff) => ff.validateFieldGroup);
export const getFieldGroupResults = lazyFunction('getFieldGroupResults', (ff) => ff.getFieldGroupResults);
