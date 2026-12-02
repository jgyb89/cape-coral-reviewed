import PropTypes from "prop-types";
import { notFound } from "next/navigation";
import Image from "next/image";
import DOMPurify from "isomorphic-dompurify";
import parse, { domToReact, attributesToProps } from "html-react-parser";
import { getBlogPostBySlug } from "@/lib/actions";
import { formatImageUrl } from "@/lib/formatImageUrl";
import BlogSidebar from "@/components/blog/BlogSidebar";
import BackButton from "@/components/blog/BackButton";
import NewsletterWidget from '@/components/blog/NewsletterWidget';
import BlogComments from "@/components/blog/BlogComments";
import AdUnit from "@/components/ads/AdUnit";
import BlogLightbox from "@/components/blog/BlogLightbox";
import { getViewer } from "@/lib/auth";
import "./BlogPost.css";
export async function generateMetadata({
  params
}) {
  const {
    slug
  } = await params;
  const post = await getBlogPostBySlug(slug);
  if (!post) {
    return {
      title: "Post Not Found | Cape Coral News"
    };
  }
  return {
    title: post.seo?.title || `${post.title} | Cape Coral News`,
    description: post.seo?.metaDesc || "Read more about this story on Cape Coral News."
  };
}
const parseOptions = {
  replace: domNode => {
    if (domNode.name === 'div' && domNode.attribs?.class === 'secure-video-embed') {
      const src = domNode.attribs['data-src'];

      // Smart Detection: Check if the URL belongs to a portrait-first platform/format
      const isPortrait = src.includes('shorts') || src.includes('tiktok');
      return <div className="blog-post__video-wrapper">
            <iframe src={src} frameBorder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen title="Video Embed" className="blog-post__video-iframe" />
          </div>;
    }

    // 2. Newsletter Widget Logic
    if (domNode.name === 'div' && domNode.attribs?.class === 'newsletter-widget-placeholder') {
      return <NewsletterWidget />;
    }

    // 3. AdSense In-Article Logic
    if (domNode.name === 'div' && domNode.attribs?.class === 'in-article-ad-placeholder') {
      return <AdUnit type="in-article" isPlain={true} />;
    }

    // 4. Keyboard-scrollable region for WordPress block tables
    if (
      domNode.name === 'figure' &&
      domNode.attribs?.class?.split(/\s+/).includes('wp-block-table')
    ) {
      const props = attributesToProps(domNode.attribs);
      return (
        <figure
          {...props}
          tabIndex={0}
          role="region"
          aria-label="Scrollable table"
        >
          {domToReact(domNode.children, parseOptions)}
        </figure>
      );
    }

    // 5. Wrap bare tables in a keyboard-scrollable region
    if (domNode.name === 'table') {
      const parentClass = domNode.parent?.attribs?.class || '';
      const isWrapped =
        parentClass.split(/\s+/).includes('wp-block-table') ||
        parentClass.split(/\s+/).includes('table-wrapper');
      if (!isWrapped) {
        const props = attributesToProps(domNode.attribs);
        return (
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-label="Scrollable table"
          >
            <table {...props}>
              {domToReact(domNode.children, parseOptions)}
            </table>
          </div>
        );
      }
    }
  }
};
export default async function BlogPostPage({
  params
}) {
  const {
    slug,
    locale
  } = await params;
  const post = await getBlogPostBySlug(slug);
  const viewer = await getViewer();
  if (!post) {
    notFound();
  }
  const formattedDate = new Date(post.date).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  });
  const categoriesString = post.categories?.nodes?.map(cat => cat.name).join(", ");
  const rawContent = post.content || "";

  // 1. Safely count and inject ad placeholders after the 3rd and 7th paragraphs
  let pCount = 0;
  const contentWithAdPlaceholders = rawContent.replace(/<\/p>/gi, match => {
    pCount++;
    if (pCount === 3 || pCount === 7) {
      return `${match}<div class="in-article-ad-placeholder"></div>`;
    }
    return match;
  });

  // 2. Extract valid video src URLs and swap the entire iframe for a safe div placeholder
  let contentWithSafePlaceholders = contentWithAdPlaceholders.replace(/<iframe[^>]*src="(https:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|player\.vimeo\.com|tiktok\.com)[^"]*)"[^>]*>[\s\S]*?<\/iframe>/gi, '<div class="secure-video-embed" data-src="$1"></div>');

  // 3. Safely extract Newsletter Shortcode OUT of <p> tags to prevent React Hydration errors
  contentWithSafePlaceholders = contentWithSafePlaceholders.replace(/<p>([\s\S]*?)\[newsletter_widget\]([\s\S]*?)<\/p>/gi, (match, before, after) => {
    const beforeHtml = before.trim() ? `<p>${before}</p>` : '';
    const afterHtml = after.trim() ? `<p>${after}</p>` : '';
    return `${beforeHtml}<div class="newsletter-widget-placeholder"></div>${afterHtml}`;
  });

  // 4. Catch any remaining shortcodes that were not wrapped in <p> tags
  contentWithSafePlaceholders = contentWithSafePlaceholders.replace(/\[newsletter_widget\]/gi, '<div class="newsletter-widget-placeholder"></div>');
  const sanitizedContent = DOMPurify.sanitize(contentWithSafePlaceholders, {
    ADD_TAGS: ["video", "source", "track"],
    ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "scrolling", "src", "type", "controls", "autoplay", "muted", "loop", "playsinline", "poster"]
  });
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    image: post.featuredImage?.node?.sourceUrl ? [formatImageUrl(post.featuredImage.node.sourceUrl)] : [],
    datePublished: post.date,
    dateModified: post.modified || post.date
  };
  return <div className="blog-post-layout">
      <script type="application/ld+json" dangerouslySetInnerHTML={{
      __html: JSON.stringify(jsonLd)
    }} />
      <article className="blog-post-main">
        <BackButton fallback="/blog" />
        <header className="blog-post__header">
          <div className="blog-post__meta">
            {categoriesString && <span className="blog-post__categories">{categoriesString}</span>}
            {categoriesString && <span className="blog-post__divider">•</span>}
            <time className="blog-post__date">{formattedDate}</time>
          </div>
          <h1 className="blog-post__title">
            {post.title}
          </h1>
        </header>

        <BlogLightbox>
          {post.featuredImage?.node?.sourceUrl && <div className="blog-post__featured-image blog-post__image-container">
              <Image src={formatImageUrl(post.featuredImage.node.sourceUrl)} alt={post.featuredImage.node.altText || post.title} fill priority className="blog-post__image" />
            </div>}

          <div className="blog-post__content">
            {parse(sanitizedContent, parseOptions)}
          </div>
        </BlogLightbox>

        {/* Inject Gated Comments Here */}
        <BlogComments postId={post.databaseId} initialComments={post.comments?.nodes} currentUser={viewer} />

        <AdUnit type="horizontal" isPlain={true} />
      </article>

      <BlogSidebar locale={locale} />
    </div>;
}
BlogPostPage.propTypes = {
  params: PropTypes.object.isRequired
};