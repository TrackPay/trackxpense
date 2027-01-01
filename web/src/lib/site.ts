import config from '../site.config.json';

export const site = config;
export const launchMail = `mailto:${config.supportEmail}?subject=${encodeURIComponent('Tell me when TrackXpense launches')}`;
/** Until the Play Store link exists, the main button offers an email at launch. */
export const cta = config.playStoreUrl
  ? { href: config.playStoreUrl, label: 'Get it on Google Play' }
  : { href: launchMail, label: 'Tell me at launch' };

export const legalPages = [
  { href: '/privacy.html', label: 'Privacy Policy' },
  { href: '/terms.html', label: 'Terms' },
  { href: '/delete-account.html', label: 'Delete your account' },
  { href: '/grievance.html', label: 'Your data rights' },
];
