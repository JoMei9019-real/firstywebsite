import { t } from './i18n.js';

// Hardware listed in the tagged READMEs, independent of the live release selector.
// Keep the PCI IDs in sync with the table in the AirPort-RTW installation guide.
const airportIds = new Map([
  ['RTL8821CE', '10ec:c821 / 10ec:b821'],
  ['RTL8822BE', '10ec:b822'],
  ['RTL8822CE', '10ec:c822 / 10ec:c82f'],
  ['RTL8814AE', '10ec:8813'],
]);

export function cardSupport(model) {
  switch (model) {
    case 'RTL8821CE':
      return t('AirPort-RTW and Feixiao both list this card. It is the best-tested model for Feixiao.');
    case 'RTL8822BE':
    case 'RTL8822CE':
      return t('AirPort-RTW supports this card. Feixiao also lists it, with less testing.');
    case 'RTL8814AE':
      return t('AirPort-RTW support is experimental. Feixiao lists this card with limited testing.');
    case 'RTL8812AE':
      return t('Only Feixiao lists this card. Hardware testing is limited.');
    case 'other-bus':
      return t('Neither driver supports USB or SDIO adapters. Both require PCIe.');
    default:
      return model ? t('Check the model and PCI ID in your hardware information. Support for other models is unconfirmed.') : '';
  }
}

export function initCompatibility() {
  const model = document.querySelector('#card-model');
  const prompt = document.querySelector('#card-prompt');
  const result = document.querySelector('#card-result');
  // Keep the prompt outside the native menu, with no adapter preselected.
  model.selectedIndex = -1;
  function render() {
    prompt.hidden = Boolean(model.value);
    result.textContent = cardSupport(model.value);
    if (!model.value) return;
    const ids = airportIds.get(model.value);
    if (ids) {
      const code = document.createElement('code');
      code.textContent = 'AirPort-RTW · ' + ids;
      result.append(code);
    }
    const source = document.createElement('small');
    source.textContent = t('Based on AirPort-RTW 1.3.0 and Feixiao 1.1.0.');
    result.append(source);
  }
  model.addEventListener('change', render);
  document.addEventListener('languagechange', render);
  document.querySelector('#card-picker').hidden = false;
  render();
}
