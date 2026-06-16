import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache to avoid rate-limiting and make loads instantaneous
feed_cache = {
    "data": None,
    "last_fetched": None
}

def clean_html_tags(html_str):
    """Strips HTML tags and normalizes whitespace for tweet text formatting."""
    if not html_str:
        return ""
    # Remove HTML tags
    text = re.sub(r'<[^>]+>', '', html_str)
    # Decode common HTML entities
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
    # Normalize multiple whitespace characters to a single space
    text = re.sub(r'\s+', ' ', text)
    return text.strip()

def fetch_and_parse_feed():
    try:
        # Fetching XML
        req = urllib.request.Request(
            FEED_URL,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) BigQueryReleaseNotesViewer/1.0"}
        )
        with urllib.request.urlopen(req, timeout=15) as response:
            xml_data = response.read()

        # Parse XML
        root = ET.fromstring(xml_data)
        
        # Namespace mapping for Atom feeds
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        
        entries = []
        for entry_elem in root.findall("atom:entry", ns):
            title_elem = entry_elem.find("atom:title", ns)
            id_elem = entry_elem.find("atom:id", ns)
            updated_elem = entry_elem.find("atom:updated", ns)
            
            # Find link
            link_elem = entry_elem.find('atom:link[@rel="alternate"]', ns)
            if link_elem is None:
                link_elem = entry_elem.find('atom:link', ns)
                
            content_elem = entry_elem.find("atom:content", ns)
            
            title = title_elem.text if title_elem is not None else ""
            entry_id = id_elem.text if id_elem is not None else ""
            updated_raw = updated_elem.text if updated_elem is not None else ""
            link = link_elem.attrib.get("href", "") if link_elem is not None else ""
            content_html = content_elem.text if content_elem is not None else ""
            
            # Parse updated date to human-readable format
            formatted_date = title # Fallback to the title which is usually like "June 15, 2026"
            try:
                if updated_raw:
                    # Strip timezone suffix for simpler parsing or extract
                    dt_str = updated_raw.split('+')[0].split('-')[0]
                    # Format: 2026-06-15T00:00:00
                    dt = datetime.fromisoformat(updated_raw.split('Z')[0].split('-07:00')[0].split('-08:00')[0])
                    formatted_date = dt.strftime("%b %d, %Y")
            except Exception:
                pass
            
            # Split updates within this entry using <h3> tags
            updates = []
            if content_html:
                # Find all <h3>Category</h3> followed by body text until the next <h3> or end of string
                pattern = re.compile(r'<h3>(.*?)</h3>\s*(.*?)(?=\s*<h3>|$)', re.DOTALL)
                matches = pattern.findall(content_html)
                
                for index, (category, body_html) in enumerate(matches):
                    category_clean = category.strip()
                    body_clean = body_html.strip()
                    text_content = clean_html_tags(body_clean)
                    
                    updates.append({
                        "id": f"{entry_id}#update-{index}",
                        "category": category_clean,
                        "html": body_clean,
                        "text": text_content
                    })
            
            # Fallback if no <h3> tags were found, treat the whole content as one general update
            if not updates and content_html.strip():
                text_content = clean_html_tags(content_html)
                updates.append({
                    "id": f"{entry_id}#update-0",
                    "category": "General",
                    "html": content_html,
                    "text": text_content
                })
                
            entries.append({
                "date": title,
                "formatted_date": formatted_date,
                "updated_raw": updated_raw,
                "link": link,
                "id": entry_id,
                "updates": updates
            })
            
        return {"success": True, "entries": entries}
    except Exception as e:
        return {"success": False, "error": str(e)}

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/notes")
def get_notes():
    force_refresh = request.args.get("refresh", "false").lower() == "true"
    
    # Check cache validity
    now = datetime.now()
    should_fetch = (
        feed_cache["data"] is None or 
        force_refresh or 
        (feed_cache["last_fetched"] and (now - feed_cache["last_fetched"]).total_seconds() > 3600)
    )
    
    if should_fetch:
        result = fetch_and_parse_feed()
        if result["success"]:
            feed_cache["data"] = result["entries"]
            feed_cache["last_fetched"] = now
            return jsonify({
                "success": True,
                "entries": result["entries"],
                "last_fetched": now.strftime("%Y-%m-%d %H:%M:%S"),
                "source": "live"
            })
        else:
            # If fetch fails but we have cached data, return cache with a warning
            if feed_cache["data"] is not None:
                return jsonify({
                    "success": True,
                    "entries": feed_cache["data"],
                    "last_fetched": feed_cache["last_fetched"].strftime("%Y-%m-%d %H:%M:%S"),
                    "source": "cache_fallback",
                    "warning": f"Could not refresh feed: {result['error']}"
                })
            return jsonify({"success": False, "error": result["error"]})
    else:
        return jsonify({
            "success": True,
            "entries": feed_cache["data"],
            "last_fetched": feed_cache["last_fetched"].strftime("%Y-%m-%d %H:%M:%S"),
            "source": "cache"
        })

if __name__ == "__main__":
    app.run(debug=True, port=5000)
