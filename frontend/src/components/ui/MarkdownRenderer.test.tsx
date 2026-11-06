import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MarkdownRenderer } from './MarkdownRenderer';

describe('MarkdownRenderer', () => {
  it('renders h1, h2, and h3 headings correctly', () => {
    const markdown = `
# Grand Title
## Section Heading
### Subsection Heading
    `;

    render(<MarkdownRenderer content={markdown} />);

    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('Grand Title');

    const h2 = screen.getByRole('heading', { level: 2 });
    expect(h2).toHaveTextContent('Section Heading');

    const h3 = screen.getByRole('heading', { level: 3 });
    expect(h3).toHaveTextContent('Subsection Heading');
  });

  it('renders bold, italic, and inline code formatting', () => {
    const markdown = 'This is **bold text** and *italic notes* with `npm run dev` inline.';

    const { container } = render(<MarkdownRenderer content={markdown} />);

    const strong = container.querySelector('strong');
    expect(strong).toHaveTextContent('bold text');

    const em = container.querySelector('em');
    expect(em).toHaveTextContent('italic notes');

    const code = container.querySelector('code');
    expect(code).toHaveTextContent('npm run dev');
  });

  it('renders unordered and ordered lists', () => {
    const markdown = `
- Alpha
- Beta
- Gamma

1. Step One
2. Step Two
    `;

    const { container } = render(<MarkdownRenderer content={markdown} />);

    const uls = container.querySelectorAll('ul');
    expect(uls.length).toBeGreaterThanOrEqual(1);
    expect(container).toHaveTextContent('Alpha');
    expect(container).toHaveTextContent('Beta');

    const ols = container.querySelectorAll('ol');
    expect(ols.length).toBeGreaterThanOrEqual(1);
    expect(container).toHaveTextContent('Step One');
    expect(container).toHaveTextContent('Step Two');
  });

  it('renders tables with headers and rows', () => {
    const markdown = `
| Milestone | Schedule |
| :--- | :--- |
| Opening Keynote | 10:00 AM |
| Commit Freeze | 05:00 PM |
    `;

    const { container } = render(<MarkdownRenderer content={markdown} />);

    const table = container.querySelector('table');
    expect(table).not.toBeNull();

    const headers = container.querySelectorAll('th');
    expect(headers[0]).toHaveTextContent('Milestone');
    expect(headers[1]).toHaveTextContent('Schedule');

    expect(container).toHaveTextContent('Opening Keynote');
    expect(container).toHaveTextContent('Commit Freeze');
  });

  it('renders GitHub style alert callouts', () => {
    const markdown = `
> [!NOTE]
> Important advisory message for participants.
    `;

    const { container } = render(<MarkdownRenderer content={markdown} />);
    expect(container).toHaveTextContent('NOTE');
    expect(container).toHaveTextContent('Important advisory message for participants.');
  });
});

