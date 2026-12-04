// Renders normalized Every.org charities into a results list. Shared by the
// directory search and the quiz results page.
export function renderResults(listElement, charitiesFound) {
  listElement.textContent = "";
  for (const charity of charitiesFound) {
    const item = document.createElement("li");
    item.className = "search-result";
    if (charity.logoUrl) {
      const logo = document.createElement("img");
      logo.src = charity.logoUrl;
      logo.alt = "";
      logo.loading = "lazy";
      logo.className = "search-result-logo";
      logo.addEventListener("error", () => { logo.remove(); });
      item.append(logo);
    }
    const body = document.createElement("div");
    body.className = "search-result-main";
    const heading = document.createElement("h3");
    const identifier = charity.slug || charity.ein;
    if (identifier) {
      const profileLink = document.createElement("a");
      profileLink.className = "text-link";
      profileLink.href = `../charity/charity.html?id=${encodeURIComponent(identifier)}`;
      profileLink.textContent = charity.name;
      heading.append(profileLink);
    } else {
      heading.textContent = charity.name;
    }
    body.append(heading);
    if (charity.location) {
      const location = document.createElement("p");
      location.className = "search-result-location";
      location.textContent = charity.location;
      body.append(location);
    }
    if (charity.description) {
      const description = document.createElement("p");
      description.textContent = charity.description;
      body.append(description);
    }
    const links = document.createElement("p");
    links.className = "search-result-links";
    if (identifier) {
      const viewLink = document.createElement("a");
      viewLink.className = "text-link";
      viewLink.href = `../charity/charity.html?id=${encodeURIComponent(identifier)}`;
      viewLink.textContent = "View profile";
      links.append(viewLink);
    }
    if (charity.websiteUrl) {
      const site = document.createElement("a");
      site.className = "text-link";
      site.href = charity.websiteUrl;
      site.target = "_blank";
      site.rel = "noopener noreferrer";
      site.textContent = "Official website";
      links.append(site);
    }
    if (links.childNodes.length) body.append(links);
    item.append(body);
    listElement.append(item);
  }
}
