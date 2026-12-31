import { ready } from 'https://lsong.org/scripts/dom/index.js';
import { parse as parseMarkdown } from 'https://lsong.org/scripts/text/markdown.js';
import { h, render, useState, useEffect, useRef } from 'https://lsong.org/scripts/react/index.js';
import { OpenAI } from 'https://lsong.org/chatgpt-demo/openai.js?v6';

const query = new URLSearchParams(location.search);
const lang = query.get('lang');
const model = query.get('model') || 'free';

const openai = new OpenAI({
  api: "https://models.lsong.org/v1",
  apiKey: "sk-lsong_startpage",
});

const searchEngines = [
  { name: 'Google', host: 'google.com', url: q => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  { name: 'Bing', host: 'bing.com', url: q => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  { name: 'DuckDuckGo', host: 'duckduckgo.com', url: q => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  { name: 'Baidu', host: 'baidu.com', url: q => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}` },
  { name: 'Yahoo', host: 'yahoo.com', url: q => `https://search.yahoo.com/search?p=${encodeURIComponent(q)}` },
];

const fallbackSearch = q => ({
  search_parameters: { q },
  fallback: true,
  organic_results: searchEngines.map((engine, index) => ({
    position: index + 1,
    title: `Search ${q} on ${engine.name}`,
    link: engine.url(q),
    displayed_link: engine.host,
    source: engine.name,
  })),
});

const search = async q => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`https://api.lsong.org/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Search request failed (${response.status})`);
    const data = await response.json();
    if (data.error || !Array.isArray(data.organic_results)) throw new Error('Search results unavailable');
    return data;
  } catch {
    return fallbackSearch(q);
  } finally {
    clearTimeout(timeout);
  }
};

const Overview = ({ result }) => {
  const [done, setDone] = useState(false);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let aborted = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90000);

    const generateSummary = async () => {
      const fulltext = result.organic_results?.reduce((acc, item, index) => {
        const text = [item.title, item.snippet, `id: #result-${index}`, item.link].join('\n');
        return `${acc}\n\n[${item.position}]. ${text}`;
      }, '');
      const questions = result.related_questions?.reduce((acc, q, index) => {
        if (!q?.question) return acc;
        return [
          acc,
          `id: #Q${index + 1}`,
          `Q: ${q.question}`,
          `A: ${q.snippet || ''}`,
          `source: [${q.title || ''}](${q.link || ''})`
        ].join('\n');
      }, 'Related Questions:\n');

      try {
        setDone(false);
        setError('');
        setSummary('');
        const prompt = `Query: ${result.search_parameters?.q}\nSearch Result: ${fulltext}\n\n${questions}`;
        const userMessage = { role: 'user', content: prompt };
        const systemMessage = {
          role: 'system',
          content: `As a search assistant, your task is to help the user understand the search results by providing a detailed summary. Highlight the key points, relevant facts, and important information found in the search results. When citing links, please use the format <sup>[[1](#result-0)]</sup>. Additionally, offer insights and context where necessary to enhance the user's comprehension. Please use ${lang || 'same language as the query'} and markdown in your response.`
        };
        const text = await openai.chat({
          model,
          system: systemMessage.content,
          messages: [userMessage],
          signal: controller.signal,
          onDelta: (_, text) => {
            if (!aborted) setSummary(text);
          },
        });
        if (!aborted && !text.trim()) throw new Error('Empty AI overview');
      } catch (err) {
        if (aborted) return;
        setError('AI overview is temporarily unavailable. The search results below are still available.');
      } finally {
        if (!aborted) setDone(true);
        clearTimeout(timeout);
      }
    };

    generateSummary();

    return () => {
      aborted = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [result]);
  return h('section', { className: 'search-section overview-section', 'aria-labelledby': 'overview-title' }, [
    h('h2', { id: 'overview-title' }, "Overview"),
    error
      ? h('p', { className: 'overview overview-error', role: 'status' }, error)
      : h('div', { className: 'overview', dangerouslySetInnerHTML: { __html: parseMarkdown(summary) } }),
    done && summary && h('form', { action: "https://lsong.org/chatgpt-demo", className: 'input-group width-full' }, [
      h('input', { name: "assistant", type: "hidden", value: summary }),
      h('input', { name: "user", className: "input input-block input-small", placeholder: "Continue with ChatGPT 🤖" }),
      h('button', { type: "submit", className: "button button-small" }, "Send"),
    ]),
  ]);
};

const SearchForm = ({ onSearch }) => {
  const [q, setKeyword] = useState('');
  const handleSearch = e => {
    e.preventDefault();
    onSearch(q);
  };
  useEffect(() => {
    const initial = query.get('q');
    if (initial) {
      setKeyword(initial);
      onSearch(initial);
    }
  }, []);
  return h('section', { className: 'search-query', 'aria-labelledby': 'search-title' }, [
    h('h2', { id: 'search-title' }, 'Search'),
    h('form', { action: 'search.html', method: 'get', role: 'search', className: 'input-group width-full full-width', onSubmit: handleSearch }, [
      h('input', {
        value: q,
        name: 'q',
        type: 'search',
        autofocus: true,
        className: 'input input-block',
        placeholder: 'Type keyword to search',
        onInput: e => setKeyword(e.target.value),
      }),
      h('button', { type: 'submit', className: 'button button-primary' }, 'Search'),
    ])
  ]);
};

const ResultList = ({ result }) => {
  return h('section', { className: 'search-section results-section', 'aria-labelledby': 'results-title' }, [
    h('h2', { id: 'results-title' }, result.fallback ? 'Search elsewhere' : 'Results'),
    result.fallback && h('p', { role: 'status' }, 'Search is temporarily unavailable. Try one of these search engines.'),
    !result.organic_results?.length && h('p', { role: 'status' }, 'No results found.'),
    h('ol', { className: 'search-results' }, result.organic_results?.map((item, index) =>
      h('li', { key: item.position || index, id: `result-${index}`, className: 'card' },
        h('article', { className: 'search-result' }, [
          h('div', { className: 'result-source' }, [
            item.favicon && h('img', { src: item.favicon, alt: '', width: 16, height: 16, loading: 'lazy' }),
            h('span', {}, item.source || item.displayed_link),
          ]),
          h('h3', null, h('a', { href: item.link }, item.title)),
          item.displayed_link && h('p', { className: 'result-url' }, item.displayed_link),
          item.snippet && h('p', { className: 'result-snippet' }, item.snippet),
          item.date && h('time', null, item.date),
        ])
      )
    ))
  ]);
}

const RelatedSearches = ({ relatedSearches }) => {
  return h('section', { className: 'search-section related-searches-section', 'aria-labelledby': 'related-searches-title' }, [
    h('h2', { id: 'related-searches-title' }, 'Related Searches'),
    h('ul', { className: 'related-searches' }, relatedSearches?.map((item, index) =>
      h('li', { key: index, className: 'card' },
        h('a', { href: `?q=${encodeURIComponent(item.query)}` }, item.query)
      )
    ))
  ]);
};

const RelatedQuestions = ({ relatedQuestions }) => {
  return h('section', { className: 'search-section related-questions-section', 'aria-labelledby': 'related-questions-title' }, [
    h('h2', { id: 'related-questions-title' }, 'Related Questions'),
    h('ul', { className: 'related-questions' }, relatedQuestions?.map((item, index) =>
      h('li', { key: index, className: 'card', id: `Q${index + 1}` },
        h('article', null, [
          h('h3', { className: 'question' }, item.snippet
            ? item.question
            : h('a', { href: `?q=${encodeURIComponent(item.question)}` }, item.question)),
          item.snippet && h('p', { className: 'answer' }, item.snippet),
          item.link && h('footer', { className: 'question-source' }, [
            item.source_logo && h('img', { src: item.source_logo, alt: '', width: 16, height: 16, loading: 'lazy' }),
            item.displayed_link && h('span', {}, item.displayed_link),
            h('a', { href: item.link }, item.title || item.displayed_link),
          ]),
        ])
      )
    ))
  ]);
};

const TopStories = ({ topStories }) => {
  return h('section', { className: 'search-section top-stories-section', 'aria-labelledby': 'top-stories-title' }, [
    h('h2', { id: 'top-stories-title' }, 'Top Stories'),
    h('ul', { className: 'top-stories' }, topStories.map((item, index) =>
      h('li', { key: index, className: 'card' },
        h('article', null, [
          item.thumbnail && h('img', { src: item.thumbnail, alt: '', loading: 'lazy' }),
          h('div', null, [
            h('h3', null, h('a', { href: item.link }, item.title)),
            h('p', { className: 'story-meta' }, [
              item.source && h('span', null, item.source),
              item.date && h('time', null, item.date),
            ]),
          ])
        ])
      )
    ))
  ]);
};

const App = () => {
  const [result, setResult] = useState({});
  const requestId = useRef(0);
  const handleSearch = async q => {
    q = q.trim();
    if (!q) return;
    const id = ++requestId.current;
    const loading = document.getElementById('loading');
    setResult({});
    loading.hidden = false;
    query.set('q', q);
    history.replaceState(null, null, '?' + query.toString());
    const data = await search(q);
    if (id !== requestId.current) return;
    setResult(data);
    loading.hidden = true;
  };
  return [
    h(SearchForm, { onSearch: handleSearch }),
    !result.fallback && result.organic_results?.length > 0 && h(Overview, { result }),
    result.organic_results && h(ResultList, { result }),
    result.top_stories && h(TopStories, { topStories: result.top_stories }),
    result.related_questions && h(RelatedQuestions, { relatedQuestions: result.related_questions }),
    result.related_searches && h(RelatedSearches, { relatedSearches: result.related_searches.filter(x => x.query) }),
  ];
};

ready(() => {
  const app = document.getElementById('app');
  render(h(App), app);
});
