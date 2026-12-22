// Every piece of site copy that is not a project entry lives here, along with contact links
// and site metadata. Components read from this file and hold no copy of their own.
// Project copy lives in src/content/projects/.

export const site = {
  name: 'Ryan Kelley',
  url: 'https://ryankelley7.github.io',
  language: 'en',
  title: 'Ryan Kelley, backend engineer in Brooklyn',
  description:
    'Ryan Kelley is a backend engineer in Brooklyn. This is his personal site: the small tools he builds for his own life, his work, and how to reach him.',
  headline: 'I build backend systems for work and small tools for my own life.',
  skipLink: 'Skip to content',
  navLabel: 'Site',

  socialImage: {
    path: '/social-preview.png',
    width: 1200,
    height: 630,
    alt: 'Ryan Kelley. I build backend systems for work and small tools for my own life.',
  },

  resume: {
    path: '/resume.pdf',
    downloadAs: 'Ryan_Kelley_Resume.pdf',
    navLabel: 'Resume',
    linkLabel: 'Resume (PDF)',
  },

  projects: {
    id: 'projects',
    heading: 'Projects',
    forMyself: {
      heading: 'For myself',
      empty: 'Nothing here yet.',
    },
    atWork: {
      heading: 'At work',
      sentence:
        'Backend engineer at Walmart Global Tech, on the marketplace pricing anomaly detection team.',
    },
    status: {
      planned: 'planned',
      'in-progress': 'in progress',
      live: 'live',
      retired: 'retired',
    },
    statusLabel: 'Status',
    startedLabel: 'Started',
    techLabel: 'Built with',
  },

  about: {
    id: 'about',
    heading: 'About',
    paragraphs: [
      "I'm a backend engineer living in Greenpoint, Brooklyn. At Walmart Global Tech I work on the systems that catch prices that look wrong on marketplace listings. I've been there since 2021, the year I finished my computer science degree at Georgetown.",
      'Away from work I play golf and tennis, and I cook. I want to play every public golf course near me, so I built NYC Public Golf to keep track.',
    ],
  },

  contact: {
    id: 'contact',
    heading: 'Contact',
    links: [
      { icon: 'email', label: 'Email', href: 'mailto:ryan.ace.kelley@gmail.com' },
      { icon: 'github', label: 'GitHub', href: 'https://github.com/ryankelley7' },
      { icon: 'linkedin', label: 'LinkedIn', href: 'https://linkedin.com/in/ryankelley7' },
    ],
  },

  notFound: {
    title: 'Page not found',
    heading: 'This page does not exist.',
    body: 'The link you followed is broken, or the page has moved.',
    homeLink: 'Go to the home page',
  },
} as const;

export type ProjectStatus = keyof typeof site.projects.status;
export type ContactIcon = (typeof site.contact.links)[number]['icon'] | 'download';
