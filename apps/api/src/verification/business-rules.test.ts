import { describe, expect, it } from 'vitest';
import {
  companyTokens,
  evaluate,
  nameInDomain,
  nameOnPage,
  pageText,
  parseWebsite,
  questionRole,
  registrable,
  type ProbeResult,
} from './business-rules.js';
import { isPublicAddress } from './business-probe.js';

const okProbe = (text: string, finalHost = 'www.frequentresearch.com'): ProbeResult => ({
  dns: 'ok',
  https: { status: 200, finalHost, title: 'Frequent Research', text },
});

describe('business check rules', () => {
  it('finds the website and company questions, not LinkedIn or address', () => {
    expect(questionRole('orgwebsite', 'Organisation website')).toBe('website');
    expect(questionRole('add-company-website', 'Company website')).toBe('website');
    expect(questionRole('add-company', 'Company / organisation name')).toBe('company');
    expect(questionRole('x1', 'Company / organisation name')).toBe('company');
    // MFR's question, before MADP knows its label (v0).
    expect(questionRole('organizationname', null)).toBe('company');
    expect(questionRole('company_name', null)).toBe('company');
    expect(questionRole('name-of-the-organization', null)).toBe('company');
    expect(questionRole('businesswebsite', null)).toBe('website');
    expect(questionRole('orgsize', null)).toBeNull();
    expect(questionRole('username', null)).toBeNull();
    expect(questionRole('orglinkedin', 'Organization LinkedIn URL')).toBeNull();
    expect(questionRole('company-address', 'Organization Address')).toBeNull();
    expect(questionRole('q-77', 'What is your company name?')).toBe('company');
    expect(questionRole('q-78', 'Name of your organisation')).toBe('company');
    expect(questionRole('orgname', 'Org')).toBe('company');
    expect(questionRole('fav-site', 'Your favourite website')).toBeNull();
  });

  it('reads web addresses the way people type them', () => {
    const a = parseWebsite('www.Shop.FrequentResearch.co.in/about');
    expect(a.ok && a.domain).toBe('frequentresearch.co.in');
    expect(a.ok && a.url.protocol).toBe('https:');
    expect(parseWebsite('http://abc.com').ok).toBe(true);
    expect(parseWebsite('my company').ok).toBe(false);
    expect(parseWebsite('ftp://abc.com').ok).toBe(false);
    expect(parseWebsite('http://127.0.0.1').ok).toBe(false);
    expect(parseWebsite('localhost:3000').ok).toBe(false);
    expect(parseWebsite('abc.c0m').ok).toBe(false);
    expect(parseWebsite('https://user:pw@abc.com').ok).toBe(false);
    expect(parseWebsite('abc.com:8080').ok).toBe(false);
    const fb = parseWebsite('facebook.com/mybusiness');
    expect(fb.ok && fb.shared).toBe(true);
    expect(registrable('a.b.example.com')).toBe('example.com');
  });

  it('matches company names to domains and pages', () => {
    expect(companyTokens('Frequent Research Fieldwork Solutions Pvt. Ltd.')).toEqual([
      'frequent',
      'research',
      'fieldwork',
    ]);
    expect(nameInDomain('Frequent Research Pvt Ltd', 'frequentresearch.com')).toBe(true);
    expect(nameInDomain('Tata Consultancy Services', 'tcs.com')).toBe(true);
    expect(nameInDomain('Acme Widgets', 'globex.com')).toBe(false);
    expect(nameOnPage('Frequent Research', 'Welcome to frequent research fieldwork')).toBe(true);
    expect(nameOnPage('Frequent Research', 'Welcome to globex')).toBe(false);
    const p = pageText(
      '<html><title>Acme &amp; Co</title><script>var x="secret"</script><p>Hello</p></html>',
    );
    expect(p.title).toBe('Acme & Co');
    expect(p.text).toContain('Hello');
    expect(p.text).not.toContain('secret');
  });

  it('only visits public addresses', () => {
    for (const ip of [
      '10.1.2.3',
      '127.0.0.1',
      '169.254.169.254',
      '192.168.1.1',
      '172.20.0.5',
      '::1',
      'fd00::1',
      '100.64.1.1',
    ])
      expect(isPublicAddress(ip)).toBe(false);
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    expect(isPublicAddress('2606:4700::1111')).toBe(true);
  });

  it('verifies a real company site that names the company', () => {
    const site = parseWebsite('frequentresearch.com');
    const r = evaluate(
      {
        website: 'frequentresearch.com',
        company: 'Frequent Research',
        emailDomain: 'gmail.com',
        duplicates: 0,
      },
      site,
      okProbe('Frequent Research market research'),
    );
    expect(r.status).toBe('verified');
    expect(r.checks.find((c) => c.key === 'email')?.result).toBe('info');
  });

  it('fails a domain that does not exist or points inside', () => {
    const site = parseWebsite('nosuchcompany-xyz.com');
    const input = { website: 'nosuchcompany-xyz.com', company: 'No Such', emailDomain: null, duplicates: 0 };
    expect(evaluate(input, site, { dns: 'no_domain', https: null }).status).toBe('failed');
    expect(evaluate(input, site, { dns: 'private', https: null }).status).toBe('failed');
    expect(evaluate({ ...input, website: 'not a site' }, parseWebsite('not a site'), null).status).toBe(
      'failed',
    );
  });

  it('sends doubtful cases to a person', () => {
    const site = parseWebsite('frequentresearch.com');
    const base = {
      website: 'frequentresearch.com',
      company: 'Frequent Research',
      emailDomain: null,
      duplicates: 0,
    };
    // Duplicate website.
    expect(evaluate({ ...base, duplicates: 2 }, site, okProbe('Frequent Research')).status).toBe(
      'needs_review',
    );
    // No company name.
    expect(evaluate({ ...base, company: null }, site, okProbe('Frequent Research')).status).toBe(
      'needs_review',
    );
    // Site blocks robots.
    expect(
      evaluate(base, site, {
        dns: 'ok',
        https: { status: 403, finalHost: 'frequentresearch.com', title: '', text: '' },
      }).status,
    ).toBe('needs_review');
    // HTTPS fails.
    expect(evaluate(base, site, { dns: 'ok', https: { error: 'it took too long to answer' } }).status).toBe(
      'needs_review',
    );
    // Shared site, no visit.
    const fb = parseWebsite('facebook.com/frequent');
    expect(evaluate({ ...base, website: 'facebook.com/frequent' }, fb, null).status).toBe('needs_review');
    // Only the company is filled.
    expect(evaluate({ ...base, website: null }, null, null).status).toBe('needs_review');
    // The name matches neither the page, the domain nor the e-mail.
    const g = parseWebsite('globex.com');
    expect(evaluate({ ...base, website: 'globex.com' }, g, okProbe('Globex', 'globex.com')).status).toBe(
      'needs_review',
    );
  });

  it('counts a work e-mail on the website domain as a match', () => {
    const site = parseWebsite('xyz-corp.in');
    const r = evaluate(
      { website: 'xyz-corp.in', company: 'Alpha Beta', emailDomain: 'mail.xyz-corp.in', duplicates: 0 },
      site,
      okProbe('Welcome', 'xyz-corp.in'),
    );
    expect(r.status).toBe('verified');
  });
});
