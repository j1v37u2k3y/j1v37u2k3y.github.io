---
layout: page
title: Projects
permalink: /projects/
description: Things I've built and put online.
---

<ul class="project-list">
{%- for project in site.data.projects.entries -%}
  {%- assign target = project.url | append: "" -%}
  {%- assign scheme = target | slice: 0, 8 -%}
  {%- assign host = target | remove_first: "https://" | split: "/" | first -%}
  {%- assign plain_host = host | url_encode -%}
  {%- assign host_key = host | prepend: "." | append: "/" -%}
  {%- assign allowed = false -%}
  {%- for domain in site.data.projects.allowed_domains -%}
    {%- assign domain_key = domain | prepend: "." | append: "/" -%}
    {%- if domain contains "." and host_key contains domain_key -%}
      {%- assign allowed = true -%}
    {%- endif -%}
  {%- endfor -%}
  {%- unless scheme == "https://" and host == plain_host and allowed -%}
    {%- continue -%}
  {%- endunless -%}
  {%- assign writeup = nil -%}
  {%- if project.writeup_post -%}
    {%- for post in site.posts -%}
      {%- assign post_file = post.path | split: "/" | last -%}
      {%- assign writeup_file = project.writeup_post | append: post.ext -%}
      {%- if post_file == writeup_file -%}
        {%- assign writeup = post -%}
        {%- break -%}
      {%- endif -%}
    {%- endfor -%}
  {%- endif -%}
  <li>
    <a href="{{ target | escape }}" target="_blank" rel="noopener">{{ project.name | escape }}</a>
    {%- if writeup %} &mdash; <a href="{{ writeup.url | relative_url }}">write-up</a>{%- endif %}
    <p>{{ project.description | escape }}</p>
  </li>
{%- endfor -%}
</ul>
