---
layout: page
title: Projects
permalink: /projects/
description: Things I've built and put online.
---

<ul class="project-list">
{%- for project in site.data.projects -%}
  <li>
    <a href="{{ project.url }}" target="_blank" rel="noopener">{{ project.name | escape }}</a>
    {%- if project.writeup %} &mdash; <a href="{% post_url 2026-08-16-just-the-tip %}">write-up</a>{%- endif %}
    <p>{{ project.description | escape }}</p>
  </li>
{%- endfor -%}
</ul>
