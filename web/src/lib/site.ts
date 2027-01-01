import config from '../site.config.json';

export const site = config;
export const launchMail = `mailto:${config.supportEmail}?subject=${encodeURIComponent('Tell me when TrackXpense launches')}`;
/** Until the Play Store link exists, the main button offers an email at launch. */
export const cta = config.playStoreUrl
  ? { href: config.playStoreUrl, label: 'Get it on Google Play' }
  : { href: launchMail, label: 'Tell me at launch' };

// `updated` is the date the sitemap gives Google. Change it only when the words on that page really change:
// Google stops trusting the dates if they move for no reason.
export const homeUpdated = '2027-01-01';
export const legalPages = [
  { href: '/privacy.html', label: 'Privacy Policy', updated: '2027-01-01' },
  { href: '/terms.html', label: 'Terms', updated: '2027-01-01' },
  { href: '/delete-account.html', label: 'Delete your account', updated: '2027-01-01' },
  { href: '/grievance.html', label: 'Your data rights', updated: '2027-01-01' },
];
