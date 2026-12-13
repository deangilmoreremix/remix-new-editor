# Personalization Modal completion checklist

Generated from `COMPLETION_TRACKER.json` by `node scripts/completion-tracker.mjs render`. Do not edit by hand.

A row is only "Behavior-tested" when the test it names exists, contains an assertion and mentions the feature's entry point (checked by `node scripts/completion-tracker.mjs check`). Words found in a file prove nothing and are not used.

**431 requirements.**

Implementation: Partially implemented 2 · Implemented and connected 230 · Needs review (not yet classified) 199

Verification: Unverified 208 · Behavior-tested 223


## 1. Advanced Website Discovery

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-01-01 | Quick Website Discovery | Implemented and connected | Behavior-tested | business_profile, pages_crawled | services/scrapling-worker/tests/test_depth_modes.py::test_quick_reads_the_home_page_and_what_it_links_to_and_returns_no_profile | — |
| PM-01-02 | Deep Website Discovery | Implemented and connected | Behavior-tested | business_profile, pages_crawled | services/scrapling-worker/tests/test_depth_modes.py::test_deep_follows_second_level_links_and_the_sitemap_and_builds_the_business_profile_without_brand_css | — |
| PM-01-03 | Complete Website Discovery | Implemented and connected | Behavior-tested | typography, palette | services/scrapling-worker/tests/test_depth_modes.py::test_complete_adds_the_brand_colours_and_fonts_read_from_the_stylesheet | — |
| PM-01-04 | Multi-Page Crawling | Implemented and connected | Behavior-tested | pages_crawled, assets | services/scrapling-worker/tests/test_depth_modes.py::test_each_deeper_mode_returns_strictly_more_than_the_one_before | — |
| PM-01-05 | JavaScript Website Discovery | Implemented and connected | Behavior-tested | _render_sync, _fetch_sync | services/scrapling-worker/tests/test_resume_progress_render.py::test_js_shell_is_rendered_only_when_enabled | A real headless render against a live JavaScript site needs the redeployed worker. |
| PM-01-06 | Automatic Sitemap Discovery | Implemented and connected | Behavior-tested | _sitemap_urls | services/scrapling-worker/tests/test_www_sitemaps_and_stylesheets.py::test_sitemap_entries_on_either_name_are_kept_and_other_domains_are_not | — |
| PM-01-07 | Intelligent Website Navigation | Implemented and connected | Behavior-tested | _score_links | services/scrapling-worker/tests/test_website_discovery.py::test_pages_that_describe_the_business_are_read_before_the_rest | — |
| PM-01-08 | Adaptive Element Recognition | Implemented and connected | Behavior-tested | extract_business_profile | services/scrapling-worker/tests/test_adaptive_store.py::test_hours_remembered_then_found_after_redesign | Persistence to Supabase uses the adaptive_elements table; the real-database round trip is not run here. |
| PM-01-09 | Structured Data Extraction | Implemented and connected | Behavior-tested | extract_business_profile, json-ld | services/scrapling-worker/tests/test_website_discovery.py::test_business_details_come_from_json_ld_with_the_method_recorded | — |
| PM-01-10 | Website Metadata Extraction | Implemented and connected | Behavior-tested | _page_metadata, theme | services/scrapling-worker/tests/test_website_discovery.py::test_page_metadata_gives_name_description_headline_and_theme_colour | — |
| PM-01-11 | Automatic Content Classification | Implemented and connected | Behavior-tested | _classify_by_url | services/scrapling-worker/tests/test_website_discovery.py::test_images_are_classified_by_what_their_address_and_text_say | — |
| PM-01-12 | Incremental Discovery | Implemented and connected | Behavior-tested | progress | services/scrapling-worker/tests/test_website_discovery.py::test_progress_is_reported_after_the_homepage_and_after_each_page_with_a_growing_result | — |
| PM-01-13 | Shared Website Crawls | Implemented and connected | Behavior-tested | crawl | services/scrapling-worker/tests/test_shared_crawl.py::test_a_second_request_for_the_same_site_shares_the_running_crawl | — |
| PM-01-14 | Duplicate Page Detection | Implemented and connected | Behavior-tested | pages_crawled, crawl | services/scrapling-worker/tests/test_website_discovery.py::test_two_addresses_that_return_the_same_page_are_read_once | — |
| PM-01-15 | WWW and Bare-Domain Discovery | Implemented and connected | Behavior-tested | _extract_links | services/scrapling-worker/tests/test_www_redirect_links.py::test_links_on_the_www_name_are_kept_when_the_bare_name_was_entered | — |
| PM-01-16 | Discovery Category Selection | Implemented and connected | Behavior-tested | categories | services/scrapling-worker/tests/test_website_discovery.py::test_only_the_asked_for_categories_are_returned | — |
| PM-01-17 | Custom Discovery Limits | Implemented and connected | Behavior-tested | max_pages, max_assets | services/scrapling-worker/tests/test_website_discovery.py::test_the_crawl_never_reads_more_pages_than_its_budget_and_keeps_at_most_max_assets | — |
| PM-01-18 | Discovery Source Tracking | Implemented and connected | Behavior-tested | source_page, extraction_method | services/scrapling-worker/tests/test_website_discovery.py::test_every_asset_and_fact_says_which_page_it_came_from_and_how_it_was_read | — |

## 2. Advanced Business Asset Finder

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-02-01 | Primary Logo Discovery | Implemented and connected | Behavior-tested | rankLogos | src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::proposes the large transparent logo first and keeps a white-on-dark logo as an alternative, not the default | — |
| PM-02-02 | Alternative Logo Discovery | Implemented and connected | Behavior-tested | rankLogos, category | src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::proposes the large transparent logo first and keeps a white-on-dark logo as an alternative, not the default; services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-03 | Transparent Logo Discovery | Implemented and connected | Behavior-tested | transparency_hint | services/scrapling-worker/tests/test_asset_kinds.py::test_transparent_and_vector_logos_are_marked_likely_and_a_photo_is_not | — |
| PM-02-04 | Horizontal Logo Discovery | Implemented and connected | Behavior-tested | orientation, width | services/scrapling-worker/tests/test_asset_kinds.py::test_declared_size_gives_orientation_so_wide_and_tall_logos_are_told_apart | — |
| PM-02-05 | Vertical Logo Discovery | Implemented and connected | Behavior-tested | orientation, portrait | services/scrapling-worker/tests/test_asset_kinds.py::test_declared_size_gives_orientation_so_wide_and_tall_logos_are_told_apart | — |
| PM-02-06 | High-Resolution Logo Discovery | Implemented and connected | Behavior-tested | score_asset, quality_score, rankLogos | services/scrapling-worker/tests/test_asset_kinds.py::test_a_bigger_picture_and_a_vector_logo_rank_above_a_small_one; src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::proposes the large transparent logo first and keeps a white-on-dark logo as an alternative, not the default | — |
| PM-02-07 | Product Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-08 | Service Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-09 | Product Packaging Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-10 | Business Owner Image Discovery | Implemented and connected | Behavior-tested | subtype, spokespersonCandidates | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is; src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::offers the owner, the spokesperson and the team as people, never choosing one for the video | — |
| PM-02-11 | Team Member Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-12 | Spokesperson Image Discovery | Implemented and connected | Behavior-tested | spokespersonCandidates | src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::offers the owner, the spokesperson and the team as people, never choosing one for the video | — |
| PM-02-13 | Storefront Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-14 | Interior Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-15 | Exterior Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-16 | Location Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-17 | Facility Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-18 | Vehicle Image Discovery | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | — |
| PM-02-19 | Website Gallery Discovery | Implemented and connected | Behavior-tested | describe_asset, gallery | services/scrapling-worker/tests/test_asset_intel.py::test_ordinary_pictures_on_a_gallery_page_are_gallery_but_specific_kinds_and_logos_keep_theirs | — |
| PM-02-20 | Website Video Discovery | Implemented and connected | Behavior-tested | videos | services/scrapling-worker/tests/test_extraction_gaps.py::test_youtube_and_vimeo_embeds_are_collected_without_tracking_params | — |
| PM-02-21 | Product Demonstration Media | Implemented and connected | Behavior-tested | video_urls | services/scrapling-worker/tests/test_inventory_gaps.py::test_a_single_item_page_keeps_the_videos_it_publishes; services/scrapling-worker/tests/test_inventory_gaps.py::test_videos_are_not_attributed_on_the_homepage_or_on_a_page_with_several_items | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-02-22 | Service Demonstration Media | Implemented and connected | Behavior-tested | video_urls | services/scrapling-worker/tests/test_inventory_gaps.py::test_a_single_service_page_keeps_the_videos_it_publishes_as_that_services_demonstration | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-02-23 | Promotional Image Discovery | Implemented and connected | Behavior-tested | subtype, brand | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is; src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::lists logos as logos, and promotional, lifestyle and background pictures as brand pictures instead of logos | — |
| PM-02-24 | Lifestyle Image Discovery | Implemented and connected | Behavior-tested | subtype, brand | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is; src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::lists logos as logos, and promotional, lifestyle and background pictures as brand pictures instead of logos | — |
| PM-02-25 | Background Image Discovery | Implemented and connected | Behavior-tested | subtype, relevance_score | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is; services/scrapling-worker/tests/test_asset_kinds.py::test_a_decorative_background_ranks_below_a_picture_of_the_business | — |
| PM-02-26 | Automatic Asset Categorization | Implemented and connected | Behavior-tested | category, _classify_by_url | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is; services/scrapling-worker/tests/test_website_discovery.py::test_images_are_classified_by_what_their_address_and_text_say | — |
| PM-02-27 | Contextual Asset Classification | Implemented and connected | Behavior-tested | reason, source_page | services/scrapling-worker/tests/test_asset_kinds.py::test_each_picture_says_which_page_it_was_on_and_why_it_got_its_kind; services/scrapling-worker/tests/test_asset_intel.py::test_ordinary_pictures_on_a_gallery_page_are_gallery_but_specific_kinds_and_logos_keep_theirs | — |
| PM-02-28 | Duplicate Asset Detection | Implemented and connected | Behavior-tested | findAlreadyImported, similarTo | src/shared/personalization/__tests__/importDedupe.test.ts::keeps only the first of two same-picture items in one import; src/shared/personalization/__tests__/useImageSimilarity.test.tsx::marks the later copy, leaves the original and the different photo alone, and removes nothing | — |
| PM-02-29 | Similar Image Detection | Implemented and connected | Behavior-tested | findSimilar | src/shared/personalization/__tests__/imageSimilarity.test.ts::marks a resized or recompressed copy as similar, not exact | — |
| PM-02-30 | Image Quality Ranking | Implemented and connected | Behavior-tested | score_asset, quality_score | services/scrapling-worker/tests/test_asset_kinds.py::test_a_bigger_picture_and_a_vector_logo_rank_above_a_small_one; services/scrapling-worker/tests/test_asset_kinds.py::test_a_thumbnail_or_a_sprite_ranks_below_the_full_picture; services/scrapling-worker/tests/test_asset_kinds.py::test_when_there_are_more_pictures_than_the_limit_the_best_ones_are_kept_in_page_order | — |
| PM-02-31 | Business Relevance Ranking | Implemented and connected | Behavior-tested | score_asset, relevance_score | services/scrapling-worker/tests/test_asset_kinds.py::test_relevance_rises_with_a_descriptive_caption_and_the_right_kind_of_page | — |
| PM-02-32 | Source-Aware Asset Matching | Implemented and connected | Behavior-tested | source_page, sourcePage, score_asset | services/scrapling-worker/tests/test_asset_kinds.py::test_relevance_rises_with_a_descriptive_caption_and_the_right_kind_of_page; src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::keeps kind, subtype, page, caption, size and scores for each picture | — |

## 3. Intelligent Business Finder and Business Research

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-03-01 | Automatic Business Research | Implemented and connected | Behavior-tested | extract_business_profile, method | services/scrapling-worker/tests/test_business_intel.py::test_contact_details_keep_where_and_how_they_were_found | — |
| PM-03-02 | Business Identity Verification | Implemented and connected | Behavior-tested | verifyBusinessIdentity | src/shared/personalization/__tests__/businessIdentity.test.ts::flags a mismatch when the name and phone both differ | — |
| PM-03-03 | Business Name Discovery | Implemented and connected | Behavior-tested | name, category | services/scrapling-worker/tests/test_business_intel.py::test_name_and_the_kind_of_business_come_from_the_structured_data | — |
| PM-03-04 | Business Category Discovery | Implemented and connected | Behavior-tested | category | services/scrapling-worker/tests/test_business_intel.py::test_name_and_the_kind_of_business_come_from_the_structured_data; services/scrapling-worker/tests/test_business_intel.py::test_a_generic_type_is_not_reported_as_the_kind_of_business | — |
| PM-03-05 | Industry Identification | Implemented and connected | Behavior-tested | businessOverview, identity | src/shared/personalization/__tests__/businessOverview.test.ts::organises the profile into the eight sections, each row with its source where there is one | — |
| PM-03-06 | Business Description Discovery | Implemented and connected | Behavior-tested | about_text | services/scrapling-worker/tests/test_business_intel.py::test_the_business_own_description_is_used_before_the_first_paragraph_of_the_page | — |
| PM-03-07 | Business History Discovery | Implemented and connected | Behavior-tested | history | services/scrapling-worker/tests/test_business_intel.py::test_history_specialties_and_the_area_served_are_kept_word_for_word | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-03-08 | Business Specialization Discovery | Implemented and connected | Behavior-tested | specialty, Specialties | services/scrapling-worker/tests/test_business_intel.py::test_history_specialties_and_the_area_served_are_kept_word_for_word; src/shared/personalization/__tests__/businessOverview.test.ts::shows where they work and what they specialise in as their own lines, apart from the selling points | — |
| PM-03-09 | Business Differentiator Discovery | Implemented and connected | Behavior-tested | selling_points, kind | services/scrapling-worker/tests/test_business_intel.py::test_what_sets_the_business_apart_is_typed_and_cited | — |
| PM-03-10 | Business Selling-Point Discovery | Implemented and connected | Behavior-tested | selling_points, source_url | services/scrapling-worker/tests/test_business_intel.py::test_what_sets_the_business_apart_is_typed_and_cited | — |
| PM-03-11 | Public Business Email Discovery | Implemented and connected | Behavior-tested | email | services/scrapling-worker/tests/test_business_intel.py::test_contact_details_keep_where_and_how_they_were_found | — |
| PM-03-12 | Business Telephone Discovery | Implemented and connected | Behavior-tested | phone | services/scrapling-worker/tests/test_business_intel.py::test_contact_details_keep_where_and_how_they_were_found | — |
| PM-03-13 | Business Address Discovery | Implemented and connected | Behavior-tested | address | services/scrapling-worker/tests/test_business_intel.py::test_contact_details_keep_where_and_how_they_were_found | — |
| PM-03-14 | Business Hours Discovery | Implemented and connected | Behavior-tested | opening_hours | services/scrapling-worker/tests/test_business_intel.py::test_opening_hours_are_listed_per_day | — |
| PM-03-15 | Social Profile Discovery | Implemented and connected | Behavior-tested | social_profiles | services/scrapling-worker/tests/test_business_intel.py::test_every_published_social_profile_is_kept_by_network | — |
| PM-03-16 | Business Owner Discovery | Implemented and connected | Behavior-tested | people | services/scrapling-worker/tests/test_business_intel.py::test_the_owner_and_the_team_are_found_with_their_roles | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-03-17 | Team Information Discovery | Implemented and connected | Behavior-tested | people | services/scrapling-worker/tests/test_business_intel.py::test_the_owner_and_the_team_are_found_with_their_roles | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-03-18 | Multi-Location Discovery | Implemented and connected | Behavior-tested | multi_location, locations | services/scrapling-worker/tests/test_business_intel.py::test_two_branches_become_two_locations_each_with_its_own_phone | — |
| PM-03-19 | Location-Specific Information | Implemented and connected | Behavior-tested | locations, phone | services/scrapling-worker/tests/test_business_intel.py::test_two_branches_become_two_locations_each_with_its_own_phone | — |
| PM-03-20 | Complete Business Summary | Implemented and connected | Behavior-tested | businessOverview | src/shared/personalization/__tests__/businessOverview.test.ts::organises the profile into the eight sections, each row with its source where there is one | — |
| PM-03-21 | Business Profile Readiness | Implemented and connected | Behavior-tested | businessOverview, readiness | src/shared/personalization/__tests__/businessOverview.test.ts::says what is available, what is missing and what still needs a person’s approval | — |
| PM-03-22 | Bulk Business Research | Implemented and connected | Behavior-tested | runBulkDiscovery, missing | src/shared/personalization/__tests__/bulkDiscovery.test.ts::counts only what each business published and names what is missing | — |

## 4. Product and Service Intelligence

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-04-01 | Automatic Product Catalog | Implemented and connected | Behavior-tested | products, price | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_several_offers_on_one_item_are_its_options_with_price_and_stock; services/scrapling-worker/tests/test_business_extractor.py::test_card_grid_catalog_without_jsonld_has_images_and_prices | — |
| PM-04-02 | Product Name Discovery | Implemented and connected | Behavior-tested | products, category | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_several_offers_on_one_item_are_its_options_with_price_and_stock | — |
| PM-04-03 | Product Description Discovery | Implemented and connected | Behavior-tested | features, benefits | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_product_keeps_its_listed_properties_as_features_and_its_own_list_as_benefits | — |
| PM-04-04 | Product Category Discovery | Implemented and connected | Behavior-tested | category | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_several_offers_on_one_item_are_its_options_with_price_and_stock | — |
| PM-04-05 | Product Price Discovery | Implemented and connected | Behavior-tested | amount, currency | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_several_offers_on_one_item_are_its_options_with_price_and_stock | — |
| PM-04-06 | Product Variant Discovery | Implemented and connected | Behavior-tested | variants | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_several_offers_on_one_item_are_its_options_with_price_and_stock | — |
| PM-04-07 | Product Availability Discovery | Implemented and connected | Behavior-tested | availability | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_several_offers_on_one_item_are_its_options_with_price_and_stock; services/scrapling-worker/tests/test_catalog_detail.py::test_unknown_availability_is_not_guessed | — |
| PM-04-08 | Product Feature Discovery | Implemented and connected | Behavior-tested | features | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_product_keeps_its_listed_properties_as_features_and_its_own_list_as_benefits | — |
| PM-04-09 | Product Benefit Discovery | Implemented and connected | Behavior-tested | benefits | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_product_keeps_its_listed_properties_as_features_and_its_own_list_as_benefits | — |
| PM-04-10 | Product Selling-Point Discovery | Implemented and connected | Behavior-tested | benefits, features | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_product_keeps_its_listed_properties_as_features_and_its_own_list_as_benefits | — |
| PM-04-11 | Featured Product Discovery | Implemented and connected | Behavior-tested | featured | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_or_product_is_featured_only_when_the_page_says_so_next_to_it; services/scrapling-worker/tests/test_catalog_detail.py::test_card_products_keep_link_amount_and_only_evidenced_featured | — |
| PM-04-12 | Product-to-Image Matching | Implemented and connected | Behavior-tested | associate_assets, buildPlan | services/scrapling-worker/tests/test_business_extractor.py::test_assets_matching_catalog_images_get_product_names; src/shared/personalization/__tests__/personalizationPlan.test.ts::gives each selected product its own photo, in order, and never an unrelated one | — |
| PM-04-13 | Product-to-Video Matching | Implemented and connected | Behavior-tested | video_urls | services/scrapling-worker/tests/test_inventory_gaps.py::test_a_single_item_page_keeps_the_videos_it_publishes | — |
| PM-04-14 | Product Purchase Link Discovery | Implemented and connected | Behavior-tested | purchase_url | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_the_buy_link_is_the_one_the_item_page_offers | — |
| PM-04-15 | Automatic Service Catalog | Implemented and connected | Behavior-tested | services, category | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart; services/scrapling-worker/tests/test_business_intel.py::test_name_and_the_kind_of_business_come_from_the_structured_data | — |
| PM-04-16 | Service Name Discovery | Implemented and connected | Behavior-tested | services, category | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart | — |
| PM-04-17 | Service Description Discovery | Implemented and connected | Behavior-tested | services, category | services/scrapling-worker/tests/test_catalog_detail.py::test_service_detail | — |
| PM-04-18 | Service Category Discovery | Implemented and connected | Behavior-tested | category | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart | — |
| PM-04-19 | Service Price Discovery | Implemented and connected | Behavior-tested | amount, currency | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart | — |
| PM-04-20 | Service Feature Discovery | Implemented and connected | Behavior-tested | features | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart | — |
| PM-04-21 | Service Benefit Discovery | Implemented and connected | Behavior-tested | benefits | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart | — |
| PM-04-22 | Service Specialization Discovery | Implemented and connected | Behavior-tested | category, area_served | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_keeps_its_category_price_area_features_and_benefits_apart | — |
| PM-04-23 | Featured Service Discovery | Implemented and connected | Behavior-tested | featured | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_a_service_or_product_is_featured_only_when_the_page_says_so_next_to_it | — |
| PM-04-24 | Service-to-Image Matching | Implemented and connected | Behavior-tested | buildPlan, services.scene1 | src/shared/personalization/__tests__/personalizationPlan.test.ts::proposes the photo the site shows with that service, offers its other photos as alternatives, and never another service’s photo | — |
| PM-04-25 | Service-to-Video Matching | Implemented and connected | Behavior-tested | video_urls | services/scrapling-worker/tests/test_inventory_gaps.py::test_a_single_service_page_keeps_the_videos_it_publishes_as_that_services_demonstration | — |
| PM-04-26 | Service Booking Link Discovery | Implemented and connected | Behavior-tested | booking_url | services/scrapling-worker/tests/test_catalog_vertical_intel.py::test_the_booking_link_is_the_reserve_action_or_the_booking_link_on_the_service_page | — |
| PM-04-27 | Restaurant Menu Discovery | Implemented and connected | Behavior-tested | products, menu | services/scrapling-worker/tests/test_verticals.py::test_menu_items_nested_in_menu_sections | — |
| PM-04-28 | Real Estate Listing Discovery | Implemented and connected | Behavior-tested | products, listing | services/scrapling-worker/tests/test_verticals.py::test_real_estate_listing | — |
| PM-04-29 | Automotive Inventory Discovery | Implemented and connected | Behavior-tested | products, vehicle | services/scrapling-worker/tests/test_verticals.py::test_vehicle_inventory_uses_stated_fields_only | — |
| PM-04-30 | Industry-Specific Catalogs | Implemented and connected | Behavior-tested | products | services/scrapling-worker/tests/test_verticals.py::test_plain_product_unchanged | — |

## 5. Automatic Brand Intelligence

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-05-01 | Automatic Brand Profile | Implemented and connected | Behavior-tested | brand, businessOverview | services/scrapling-worker/tests/test_brand_intel.py::test_the_crawl_puts_every_brand_fact_from_the_stylesheet_on_the_profile; src/shared/personalization/__tests__/brandIntelligence.test.ts::the overview lists the secondary colour with the others and shows a tagline that differs from the slogan | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-02 | Primary Brand Color Discovery | Implemented and connected | Behavior-tested | primary | services/scrapling-worker/tests/test_brand_intel.py::test_colours_are_given_by_role_and_a_palette_is_kept_without_inventing_any | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-03 | Secondary Brand Color Discovery | Implemented and connected | Behavior-tested | secondary, secondary_color | services/scrapling-worker/tests/test_brand_intel.py::test_a_secondary_colour_is_the_next_most_used_when_the_css_names_none; src/shared/personalization/__tests__/brandIntelligence.test.ts::a saved profile keeps the new brand fields | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-04 | Accent Color Discovery | Implemented and connected | Behavior-tested | accent | services/scrapling-worker/tests/test_brand_intel.py::test_colours_are_given_by_role_and_a_palette_is_kept_without_inventing_any | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-05 | Background Color Discovery | Implemented and connected | Behavior-tested | background | services/scrapling-worker/tests/test_brand_intel.py::test_the_page_background_is_the_colour_the_body_rule_gives | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-06 | Automatic Color Palette | Implemented and connected | Behavior-tested | palette | services/scrapling-worker/tests/test_brand_intel.py::test_colours_are_given_by_role_and_a_palette_is_kept_without_inventing_any | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-07 | Website Typography Discovery | Implemented and connected | Behavior-tested | heading, body | services/scrapling-worker/tests/test_brand_intel.py::test_heading_and_body_fonts_come_from_their_own_rules_with_weight_and_style | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-08 | Browser-Rendered Font Discovery | Implemented and connected | Behavior-tested | computed, rendered | services/scrapling-worker/tests/test_brand_roles.py::test_computed_style_reads_first_named_family_weight_and_style; services/scrapling-worker/tests/test_brand_roles.py::test_rendered_style_fills_the_brand_and_keeps_existing_values | Only a fixture check; real rendering needs the redeployed worker. Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-09 | Heading Font Discovery | Implemented and connected | Behavior-tested | heading | services/scrapling-worker/tests/test_brand_roles.py::test_heading_and_body_come_from_the_rules_that_name_them | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-10 | Body Font Discovery | Implemented and connected | Behavior-tested | body | services/scrapling-worker/tests/test_brand_roles.py::test_heading_and_body_come_from_the_rules_that_name_them | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-11 | Font Weight Discovery | Implemented and connected | Behavior-tested | weight | services/scrapling-worker/tests/test_brand_roles.py::test_weight_and_style_come_from_the_rules_that_state_them | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-12 | Font Style Discovery | Implemented and connected | Behavior-tested | style | services/scrapling-worker/tests/test_brand_roles.py::test_weight_and_style_come_from_the_rules_that_state_them | Worker 2026.12.19 is not yet deployed to Beam, so these fields are not seen on a real site yet. |
| PM-05-13 | Compatible Font Matching | Implemented and connected | Behavior-tested | recommendFont | src/shared/personalization/__tests__/fontRecommend.test.ts::picks the nearest embedded character for a font the editor does not include | — |
| PM-05-14 | Automatic Brand Font Recommendations | Implemented and connected | Behavior-tested | buildPlan, brandFont | src/shared/personalization/__tests__/personalizationPlan.test.ts::matches each website font to the nearest embedded font and proposes applying both | — |
| PM-05-15 | Automatic Brand Font Application | Implemented and connected | Behavior-tested | brandFont, setBrandFonts | src/shared/personalization/__tests__/planApply.test.ts::applies the weight and style with the font, and undo restores the previous fonts whole | The font-to-video path is checked in real Chromium (canvas, then a VP8 WebM file, then a frame decoded with ffmpeg: weights and italics change the frame, widths match the font, a one-weight font is not faked bold). The full composition export through the app's export button has not been compared yet. |
| PM-05-16 | Brand Logo Variations | Implemented and connected | Behavior-tested | logo | services/scrapling-worker/tests/test_asset_kinds.py::test_declared_size_gives_orientation_so_wide_and_tall_logos_are_told_apart; services/scrapling-worker/tests/test_asset_kinds.py::test_transparent_and_vector_logos_are_marked_likely_and_a_photo_is_not | Worker 2026.12.19 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-05-17 | Brand Messaging Discovery | Implemented and connected | Behavior-tested | messaging | services/scrapling-worker/tests/test_brand_intel.py::test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them | Worker 2026.12.19 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-05-18 | Slogan Discovery | Implemented and connected | Behavior-tested | slogan | services/scrapling-worker/tests/test_brand_intel.py::test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them | Worker 2026.12.19 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-05-19 | Tagline Discovery | Implemented and connected | Behavior-tested | tagline | services/scrapling-worker/tests/test_brand_intel.py::test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them; services/scrapling-worker/tests/test_brand_intel.py::test_no_tagline_is_made_up_when_the_site_marks_none; src/shared/personalization/__tests__/brandIntelligence.test.ts::does not repeat a tagline that is the same words as the slogan | Worker 2026.12.19 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-05-20 | Brand Headline Discovery | Implemented and connected | Behavior-tested | headline | services/scrapling-worker/tests/test_brand_intel.py::test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them | Worker 2026.12.19 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-05-21 | Brand Tone Suggestions | Implemented and connected | Behavior-tested | classifyTone | src/shared/personalization/__tests__/brandTone.test.ts::reads a luxury tone from the business’s own words and shows the words it used | — |
| PM-05-22 | Brand Personality Suggestions | Implemented and connected | Behavior-tested | readBrandStyle | src/shared/personalization/__tests__/brandStyle.test.ts::reads a dark page with a vivid warm colour and a serif | — |
| PM-05-23 | Brand Imagery Classification | Implemented and connected | Behavior-tested | category, subtype | services/scrapling-worker/tests/test_asset_kinds.py::test_every_kind_of_picture_is_found_and_called_what_it_is | Worker 2026.12.19 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-05-24 | Brand Visual Style Recommendations | Implemented and connected | Behavior-tested | readBrandStyle | src/shared/personalization/__tests__/brandStyle.test.ts::reads a light page with a cool, muted colour and a sans | — |
| PM-05-25 | Reusable Brand Kits | Implemented and connected | Behavior-tested | buildBrandKit, applyBrandKit | src/shared/personalization/brand/__tests__/brandKit.test.ts::sets the three brand colours and recolours only layers that had an explicit colour | — |
| PM-05-26 | Brand Profile Refresh | Implemented and connected | Behavior-tested | combineSameSite | src/shared/personalization/__tests__/scenarios/discoveryMerge.scenario.test.ts::a correction the customer made survives the re-run, and rows from the re-run are still added; src/shared/personalization/__tests__/brandIntelligence.test.ts::a second run for the same site keeps the secondary colour and tagline the first run found | — |

## 6. Marketing and Sales Intelligence

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-06-01 | Promotional Offer Discovery | Implemented and connected | Behavior-tested | offers | services/scrapling-worker/tests/test_marketing_intel.py::test_an_offer_keeps_its_own_discount_code_conditions_and_limit | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-02 | Discount Discovery | Implemented and connected | Behavior-tested | discount, offerTerms | services/scrapling-worker/tests/test_marketing_intel.py::test_an_offer_keeps_its_own_discount_code_conditions_and_limit; services/scrapling-worker/tests/test_marketing_intel.py::test_a_free_estimate_is_a_discount_of_its_own_and_states_nothing_it_does_not_say; src/shared/personalization/__tests__/marketingIntelligence.test.ts::an offer shows the discount, code, conditions and limit it states, and nothing it does not | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-03 | Special Offer Discovery | Implemented and connected | Behavior-tested | limited | services/scrapling-worker/tests/test_marketing_intel.py::test_an_offer_keeps_its_own_discount_code_conditions_and_limit | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-04 | Seasonal Promotion Discovery | Implemented and connected | Behavior-tested | season | services/scrapling-worker/tests/test_marketing_intel.py::test_an_offer_keeps_its_own_discount_code_conditions_and_limit | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-05 | Event Discovery | Implemented and connected | Behavior-tested | events | services/scrapling-worker/tests/test_marketing_intel.py::test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-06 | Testimonial Discovery | Implemented and connected | Behavior-tested | testimonials | services/scrapling-worker/tests/test_marketing_intel.py::test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-07 | Review Discovery | Implemented and connected | Behavior-tested | testimonials, review | services/scrapling-worker/tests/test_marketing_intel.py::test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-08 | Rating Discovery | Implemented and connected | Behavior-tested | rating_summary | services/scrapling-worker/tests/test_marketing_intel.py::test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-09 | Customer Success Story Discovery | Implemented and connected | Behavior-tested | success_story | services/scrapling-worker/tests/test_marketing_intel.py::test_a_case_study_block_is_a_success_story_with_its_own_heading | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-10 | Case Study Discovery | Implemented and connected | Behavior-tested | success_story, case-study | services/scrapling-worker/tests/test_marketing_intel.py::test_a_case_study_block_is_a_success_story_with_its_own_heading | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-11 | Business Guarantee Discovery | Implemented and connected | Behavior-tested | guarantee | services/scrapling-worker/tests/test_marketing_intel.py::test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-12 | Unique Selling Proposition Discovery | Implemented and connected | Behavior-tested | reason | services/scrapling-worker/tests/test_marketing_intel.py::test_the_reasons_a_page_gives_for_choosing_it_are_kept_word_for_word | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-13 | Frequently Asked Question Discovery | Implemented and connected | Behavior-tested | faqs | services/scrapling-worker/tests/test_marketing_intel.py::test_the_guarantee_the_rating_the_review_the_faq_and_the_event_are_each_read_with_their_source | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-14 | Marketing Headline Discovery | Implemented and connected | Behavior-tested | headline | services/scrapling-worker/tests/test_brand_intel.py::test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-15 | Marketing Message Discovery | Implemented and connected | Behavior-tested | messaging | services/scrapling-worker/tests/test_brand_intel.py::test_the_slogan_the_tagline_the_headline_and_the_message_are_each_read_from_where_the_site_puts_them | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-16 | CTA Discovery | Implemented and connected | Behavior-tested | ctas | services/scrapling-worker/tests/test_marketing_intel.py::test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-17 | Booking Link Discovery | Implemented and connected | Behavior-tested | booking | services/scrapling-worker/tests/test_marketing_intel.py::test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-18 | Reservation Link Discovery | Implemented and connected | Behavior-tested | reservation | services/scrapling-worker/tests/test_marketing_intel.py::test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-19 | Appointment Link Discovery | Implemented and connected | Behavior-tested | appointment | services/scrapling-worker/tests/test_marketing_intel.py::test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-20 | Shopping Link Discovery | Implemented and connected | Behavior-tested | shopping | services/scrapling-worker/tests/test_marketing_intel.py::test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-21 | Contact Link Discovery | Implemented and connected | Behavior-tested | contact | services/scrapling-worker/tests/test_marketing_intel.py::test_each_link_says_whether_it_books_reserves_schedules_shops_or_contacts | Worker 2026.12.20 is not yet deployed to Beam, so this is not seen on a real site yet. |
| PM-06-22 | Marketing Opportunity Suggestions | Implemented and connected | Behavior-tested | videoIdeas | src/shared/personalization/__tests__/marketingIntelligence.test.ts::the video ideas follow the published facts and each names its source; src/shared/personalization/__tests__/marketingIntelligence.test.ts::a success story and an offer with no end date say what must be confirmed first | — |
| PM-06-23 | Personalized Marketing Copy | Implemented and connected | Behavior-tested | toneContent, discoveredVariables | src/shared/personalization/__tests__/brandTone.test.ts::changes the lines with the tone (a label alone would not); src/shared/personalization/__tests__/marketingIntelligence.test.ts::the live offer's discount and the first price reach the spoken variables, and a typed value is not replaced | — |
| PM-06-24 | Promotional Video Recommendations | Implemented and connected | Behavior-tested | recommendTemplates, rec | src/shared/personalization/guided/__tests__/templateHierarchy.test.ts::a service promotion clip is offered to a business that lists services | — |

## 7. Automatic Video Personalization

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-07-01 | Automatic Business Name Personalization | Implemented and connected | Behavior-tested | businessName | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-02 | Automatic Logo Personalization | Implemented and connected | Behavior-tested | imported, logo | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-03 | Automatic Brand Color Personalization | Implemented and connected | Behavior-tested | colors | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-04 | Automatic Brand Font Personalization | Implemented and connected | Behavior-tested | fonts | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the preview settings; the encoded-video check of the font path is in docs/personalization/evidence/font-export-check.txt, the full composition export is not compared yet. |
| PM-07-05 | Automatic Product Personalization | Implemented and connected | Behavior-tested | productService | src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::choosing one product puts that product, its name and its photo on the video, and no other product | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-06 | Automatic Service Personalization | Implemented and connected | Behavior-tested | productService | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-07 | Automatic Location Personalization | Implemented and connected | Behavior-tested | location | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::the facts a customer can choose to use fill the contact, address and description fields, each with its source page | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-08 | Automatic Contact Personalization | Implemented and connected | Behavior-tested | phone, email | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::the facts a customer can choose to use fill the contact, address and description fields, each with its source page; src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-09 | Automatic Offer Personalization | Implemented and connected | Behavior-tested | offer | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-10 | Automatic Headline Personalization | Implemented and connected | Behavior-tested | headline | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-11 | Automatic Text Overlay Personalization | Implemented and connected | Behavior-tested | layers | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-12 | Automatic CTA Personalization | Implemented and connected | Behavior-tested | callToAction | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame; src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::what the customer already chose is kept: a typed offer and call to action are not replaced by default | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-13 | Automatic Product Image Replacement | Implemented and connected | Behavior-tested | imported, products | src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::choosing one product puts that product, its name and its photo on the video, and no other product; src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::two products fill two photo slots in the order chosen, each with its own photo | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-14 | Automatic Service Image Replacement | Implemented and connected | Behavior-tested | imported, products | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-15 | Automatic Background Replacement | Implemented and connected | Behavior-tested | brand | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-16 | Presenter Image Recommendations | Implemented and connected | Behavior-tested | spokespersonCandidates | src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::offers the owner, the spokesperson and the team as people, never choosing one for the video | — |
| PM-07-17 | Face Replacement Asset Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-18 | Full-Person Replacement Asset Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-19 | Scene Recreation Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-20 | Opening Frame Personalization | Implemented and connected | Behavior-tested | firstFrame | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-21 | Closing Frame Personalization | Implemented and connected | Behavior-tested | lastFrame | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-22 | Intro Personalization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-23 | Outro Personalization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-24 | Personalized End Screens | Implemented and connected | Behavior-tested | endCard | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-25 | Personalized Voiceover Preparation | Implemented and connected | Behavior-tested | discoveredVariables | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::the spoken variables carry the discount, the booking link and the business facts into the speech tools | — |
| PM-07-26 | Personalized Script Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-27 | Personalized Caption Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-28 | Personalized Marketing Messaging | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-29 | Scene-Specific Personalization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-30 | Template-Based Personalization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-31 | Product Showcase Personalization | Implemented and connected | Behavior-tested | imported | src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::two products fill two photo slots in the order chosen, each with its own photo | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-32 | Service Showcase Personalization | Implemented and connected | Behavior-tested | imported | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-07-33 | Motion Graphics Personalization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-34 | Brand Reference Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-07-35 | Personalized Video Preview | Needs review (not yet classified) | Unverified | — | — | — |

## 8. Intelligent Asset Assignment

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-08-01 | Automatic Logo Assignment | Implemented and connected | Behavior-tested | logo | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-02 | Automatic Product Assignment | Implemented and connected | Behavior-tested | imported | src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::choosing one product puts that product, its name and its photo on the video, and no other product; src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::two products fill two photo slots in the order chosen, each with its own photo | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-03 | Automatic Service Assignment | Implemented and connected | Behavior-tested | imported | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-04 | Automatic Presenter Asset Assignment | Implemented and connected | Behavior-tested | spokespersonCandidates | src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::offers the owner, the spokesperson and the team as people, never choosing one for the video | — |
| PM-08-05 | Automatic Background Assignment | Implemented and connected | Behavior-tested | brand | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-06 | Automatic Brand Asset Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-08-07 | Automatic Opening Frame Assignment | Implemented and connected | Behavior-tested | firstFrame | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-08 | Automatic Closing Frame Assignment | Implemented and connected | Behavior-tested | lastFrame | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-09 | Automatic CTA Graphic Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-08-10 | Automatic Scene Assignment | Implemented and connected | Behavior-tested | imported | src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::two products fill two photo slots in the order chosen, each with its own photo | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-11 | Aspect-Ratio Compatibility | Needs review (not yet classified) | Unverified | — | — | — |
| PM-08-12 | Image Resolution Compatibility | Needs review (not yet classified) | Unverified | — | — | — |
| PM-08-13 | Transparency Compatibility | Implemented and connected | Behavior-tested | rankLogos | src/shared/personalization/__tests__/scenarios/assetKinds.scenario.test.tsx::proposes the large transparent logo first and keeps a white-on-dark logo as an alternative, not the default | — |
| PM-08-14 | Contextual Relevance Ranking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-08-15 | Product Relevance Matching | Implemented and connected | Behavior-tested | relatedName, nothing-found | src/shared/personalization/__tests__/scenarios/ecommerce.scenario.test.ts::a product with no photo of its own gets none, rather than another product's photo | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-16 | Service Relevance Matching | Implemented and connected | Behavior-tested | imported | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-17 | Automatic Image Quality Ranking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-08-18 | Alternative Asset Recommendations | Implemented and connected | Behavior-tested | alternatives | src/shared/personalization/__tests__/personalizationPlan.test.ts::offers the product’s other photos as alternatives | — |
| PM-08-19 | Recommended Asset Selection | Implemented and connected | Behavior-tested | selectedByDefault, imported | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-20 | Automatic Field Population | Implemented and connected | Behavior-tested | form | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-21 | One-Click Asset Application | Implemented and connected | Behavior-tested | applyDefaults, imported | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::applying the ticked suggestions fills the business, text, links, colours, fonts, logo, service photos and opening frame | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |
| PM-08-22 | Manual Selection Preservation | Implemented and connected | Behavior-tested | callToAction, undo | src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::what the customer already chose is kept: a typed offer and call to action are not replaced by default; src/shared/personalization/__tests__/scenarios/localService.scenario.test.ts::undo puts every control back as it was, and removes the photos it added | Applied to the video's controls and unit-tested against a recording stand-in for them; the rendered preview and exported video of these states have not been compared yet. |

## 9. Intelligent Video Template Recommendations

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-09-01 | Industry-Based Recommendations | Implemented and connected | Behavior-tested | offered | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::restaurants, dealerships and online stores get clips made for them; src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::a real estate agency gets exactly the two real estate clips in the library | — |
| PM-09-02 | Exact Niche Matching | Implemented and connected | Behavior-tested | niche, levels | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::restaurants, dealerships and online stores get clips made for them | — |
| PM-09-03 | Related Niche Matching | Implemented and connected | Behavior-tested | related, level | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::restaurants, dealerships and online stores get clips made for them; src/shared/personalization/guided/__tests__/templateHierarchy.test.ts::a trade with no clip of its own gets a sibling trade clip, labelled as the same kind of work | — |
| PM-09-04 | Parent Industry Matching | Implemented and connected | Behavior-tested | parent, level | src/shared/personalization/guided/__tests__/templateHierarchy.test.ts::a trade with no clip of its own gets a sibling trade clip, labelled as the same kind of work | — |
| PM-09-05 | General Business Matching | Implemented and connected | Behavior-tested | general, levels | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::trades and professions: the library has no clip made for them, and says so | The demo library has no clip made for trades or professions (plumber, electrician, roofing, cleaning, dentist, accountant): those get none, or only general-purpose clips labelled as not made for them. This is library content, nothing is invented. |
| PM-09-06 | Product-Based Recommendations | Implemented and connected | Behavior-tested | productNames, recommendTemplates | src/shared/personalization/guided/__tests__/templateMatch.test.ts::uses the business’s own product names as a reason | — |
| PM-09-07 | Service-Based Recommendations | Implemented and connected | Behavior-tested | Service promotion spot, withOffer | src/shared/personalization/guided/__tests__/templateHierarchy.test.ts::a service promotion clip is offered to a business that lists services; src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::trades and professions: the library has no clip made for them, and says so | — |
| PM-09-08 | Marketing Objective Matching | Implemented and connected | Behavior-tested | offer, recommendTemplates | src/shared/personalization/guided/__tests__/templateMatch.test.ts::prefers promotional clips only for a live offer, not an expired one | — |
| PM-09-09 | Brand Tone Matching | Implemented and connected | Behavior-tested | tone, recommendTemplates | src/shared/personalization/guided/__tests__/templateMatch.test.ts::lets a chosen tone nudge the order and says so | — |
| PM-09-10 | Available Asset Matching | Implemented and connected | Behavior-tested | missing, recommendTemplates | src/shared/personalization/guided/__tests__/templateMatch.test.ts::says what is missing instead of promising photos the business does not have | — |
| PM-09-11 | Required Role Matching | Implemented and connected | Behavior-tested | recommendTemplates, supports | src/shared/personalization/guided/__tests__/templateMatch.test.ts::never offers a presenter: a clip with a person says it is chosen by the user | Roles are judged from the clip description and counts of what was found, not from the clip layers. |
| PM-09-12 | Aspect-Ratio Matching | Implemented and connected | Behavior-tested | wantedAspect, recommendTemplates | src/shared/personalization/guided/__tests__/templateMatch.test.ts::ranks the asked-for shape first and says so, and says when a clip is shaped differently | Shape is only used when a person asks for one, by design. |
| PM-09-13 | Template Suitability Ranking | Implemented and connected | Behavior-tested | recommendTemplates, score | src/shared/personalization/guided/__tests__/templateMatch.test.ts::is deterministic and respects the limit | — |
| PM-09-14 | Recommendation Explanations | Implemented and connected | Behavior-tested | reasons | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::every suggestion explains itself and says what the business still lacks; src/shared/personalization/guided/__tests__/templateHierarchy.test.ts::every trade with no clip of its own still gets the general-purpose clips, honestly labelled | — |
| PM-09-15 | Missing Asset Identification | Implemented and connected | Behavior-tested | missing, recommendTemplates | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::every suggestion explains itself and says what the business still lacks; src/shared/personalization/guided/__tests__/templateMatch.test.ts::says what is missing instead of promising photos the business does not have | — |
| PM-09-16 | Unsupported Niche Fallback | Implemented and connected | Behavior-tested | reasons | src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::trades and professions: the library has no clip made for them, and says so; src/shared/personalization/guided/__tests__/realLibraryNiches.test.ts::a plumber whose service is drain cleaning is still a plumber, not a cleaning company | The demo library has no clip made for trades or professions (plumber, electrician, roofing, cleaning, dentist, accountant): those get none, or only general-purpose clips labelled as not made for them. This is library content, nothing is invented. |
| PM-09-17 | Simple Mode Recommendations | Implemented and connected | Behavior-tested | recommended | src/shared/personalization/guided/__tests__/stepChooseVideoRecommended.test.tsx::lists matching videos for a known business, each with a reason, and does not pick any by itself; src/shared/personalization/guided/__tests__/stepChooseVideoRecommended.test.tsx::says there is no close match for a business nothing in the library fits | — |
| PM-09-18 | Advanced Mode Recommendations | Implemented and connected | Behavior-tested | setPreviewVideo | src/shared/personalization/guided/__tests__/stepChooseVideoRecommended.test.tsx::picking a recommendation sets that demo as the preview video | Advanced Mode mounts the same StepChooseVideo (PersonalizationModal), so it shows the same list; a browser check of Advanced Mode is still open. |

## 10. Speech, Dubbing and Lip Sync

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-10-01 | Connect Existing Dubbing Tools | Implemented and connected | Behavior-tested | dub | src/shared/personalization/guided/__tests__/dubPanel.test.tsx::on Start, dubs, puts the result in the preview and offers the original back | Provider calls are checked against contract stand-ins only: no live dubbing or lip-sync job has been run (it spends credits and needs approval). |
| PM-10-02 | Connect Existing Lip-Sync Tools | Implemented and connected | Behavior-tested | lip | src/shared/personalization/guided/__tests__/lipSyncPanel.test.tsx::on Start, uploads, lip syncs, puts the result in the preview and offers the original back | Provider calls are checked against contract stand-ins only: no live dubbing or lip-sync job has been run (it spends credits and needs approval). |
| PM-10-03 | Transfer Personalized Scripts to Dubbing | Partially implemented | Unverified | video | src/shared/personalization/guided/__tests__/dubPanel.test.tsx::sends the translate model the video and the language, and returns the dubbed address | The dubbing model (video translate) takes a video and a language, not a script, so a personalized script cannot feed it. The script is spoken by the local voice (Scenario D) and the spoken audio goes to lip-sync; this row stays partial for that reason. |
| PM-10-04 | Transfer Approved Audio to Lip-Sync | Implemented and connected | Behavior-tested | audio | src/shared/personalization/guided/__tests__/lipSyncPanel.test.tsx::on Start, uploads, lip syncs, puts the result in the preview and offers the original back | Provider calls are checked against contract stand-ins only: no live dubbing or lip-sync job has been run (it spends credits and needs approval). |
| PM-10-05 | Transfer Source Video and Language Settings | Implemented and connected | Behavior-tested | language | src/shared/personalization/guided/__tests__/dubPanel.test.tsx::sends the translate model the video and the language, and returns the dubbed address | Provider calls are checked against contract stand-ins only: no live dubbing or lip-sync job has been run (it spends credits and needs approval). |
| PM-10-06 | Return Dubbed Videos to the Modal | Implemented and connected | Behavior-tested | setPreviewVideo | src/shared/personalization/guided/__tests__/dubPanel.test.tsx::on Start, dubs, puts the result in the preview and offers the original back | Provider calls are checked against contract stand-ins only: no live dubbing or lip-sync job has been run (it spends credits and needs approval). |
| PM-10-07 | Return Lip-Synced Videos to the Modal | Implemented and connected | Behavior-tested | setPreviewVideo | src/shared/personalization/guided/__tests__/lipSyncPanel.test.tsx::on Start, uploads, lip syncs, puts the result in the preview and offers the original back | Provider calls are checked against contract stand-ins only: no live dubbing or lip-sync job has been run (it spends credits and needs approval). |
| PM-10-08 | Preview and Approve Completed Videos | Implemented and connected | Behavior-tested | undo | src/shared/personalization/guided/__tests__/dubPanel.test.tsx::on Start, dubs, puts the result in the preview and offers the original back; src/shared/personalization/guided/__tests__/lipSyncPanel.test.tsx::on Start, uploads, lip syncs, puts the result in the preview and offers the original back | The result replaces the preview video and the original can be put back; there is no separate approve button beyond keeping it. |
| PM-10-09 | Credit Disclosure Before Generation | Implemented and connected | Behavior-tested | dub-cost, credits | src/shared/personalization/guided/__tests__/dubPanel.test.tsx::starts nothing until the box is ticked and Start is pressed, and shows the provider estimate; src/shared/personalization/__tests__/lipSyncJob.test.ts::names credits, the upload, cancel limits and that nothing auto-starts, without inventing a price | — |
| PM-10-10 | Functional Integrations Replace Notes | Implemented and connected | Unverified | spoken-cost, dub-done | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::says what this uses: no credits for the local voice, and that dubbing and lip-sync are separate; src/shared/personalization/guided/__tests__/dubPanel.test.tsx::on Start, dubs, puts the result in the preview and offers the original back | remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |
| PM-10-11 | Generation Progress and Cancellation | Implemented and connected | Behavior-tested | cancel, Cancelled | src/shared/personalization/__tests__/lipSyncJob.test.ts::cancel while the provider is working rejects without waiting for it; src/shared/personalization/guided/__tests__/dubPanel.test.tsx::stopping rejects at once with DubCancelled | Progress is two stages (uploading, generating); the provider reports no percentage. |
| PM-10-12 | Synchronize Replacement Audio with Video Timing | Implemented and connected | Unverified | video | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::warns when the speech is longer than the video, offers the speed that fits, and asks before adding it anyway | Timing is matched by fitting the whole line to the video length (speed). Word-level timing for replaced words comes from the transcript editor. remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |
| PM-10-13 | Reuse Existing Speech Generation | Implemented and connected | Unverified | voiceover | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::speaks the line with this business details, shows what was said, and adds it to the audio mix as a voiceover | remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |
| PM-10-14 | Reuse Existing Transcription | Implemented and connected | Unverified | transcribe | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::transcribes the source video URL with the chosen model, and makes a selected word a variable | remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |
| PM-10-15 | Reuse Existing Translation | Implemented and connected | Behavior-tested | business | src/shared/personalization/guided/__tests__/translatePanel.test.tsx::translates with this business as the profile and shows an editable result | Translation covers only the verified language pairs; unsupported pairs are not offered. |
| PM-10-16 | Product Names to Spoken Variables | Implemented and connected | Behavior-tested | productName | src/shared/personalization/__tests__/scenarios/speech.scenario.test.ts::a tea shop: the product name and its price are available to the line, not the plumber's words | — |
| PM-10-17 | Service Names to Spoken Variables | Implemented and connected | Behavior-tested | serviceName | src/shared/personalization/__tests__/scenarios/speech.scenario.test.ts::a service the website lists is spoken by its own name: serviceName | — |
| PM-10-18 | Offers to Spoken Variables | Implemented and connected | Behavior-tested | offer | src/shared/personalization/__tests__/scenarios/speech.scenario.test.ts::a published offer is spoken as the website worded it: offer | — |
| PM-10-19 | Locations to Spoken Variables | Implemented and connected | Behavior-tested | location | src/shared/personalization/__tests__/scenarios/speech.scenario.test.ts::the place the website gives is spoken as the location: location | — |
| PM-10-20 | Approved CTAs to Spoken Variables | Implemented and connected | Behavior-tested | callToAction | src/shared/personalization/__tests__/scenarios/speech.scenario.test.ts::what the customer typed beats what the website published | — |
| PM-10-21 | Populate Transcript Personalization Controls | Implemented and connected | Unverified | variable | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::transcribes the source video URL with the chosen model, and makes a selected word a variable | Facts reach the same {{variables}} the transcript editor uses; a word is still made a variable by the customer selecting it. remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |
| PM-10-22 | Populate Personalized Speech Controls | Implemented and connected | Unverified | business | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::offers lines from the business details to edit, and replaces its own default but not what the person wrote | remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |
| PM-10-23 | Business Profiles to Batch Speech | Partially implemented | Unverified | speech | src/shared/personalization/__tests__/bulkPlans.test.ts::a business with nothing published gets no invented brand or speech details | Each business gets its own prepared spoken variables with sources; generating audio for every business in one batch is not built (each is spoken when its plan is opened). |
| PM-10-24 | Preserve Pronunciation Controls and Speech Comparison | Implemented and connected | Unverified | spoken-pron, compare-a | src/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx::passes pronunciation overrides, voice and speed to the engine; src/shared/personalization/guided/__tests__/speechCompare.test.tsx::starts on A (original) and shows both choices | remix-new-editor has a different version of this panel, so the OpenHiggsBolt test that proves this row does not run here; verified in OpenHiggsBolt only. |

## 11. Simple Mode Enhancements

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-11-01 | Find Your Business | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-02 | Your Video | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-03 | Personalize | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-04 | Preview and Approve | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-05 | Automatic Business Profile Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-06 | Automatic Product Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-07 | Automatic Service Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-08 | Automatic Logo Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-09 | Automatic Brand Application | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-10 | Automatic Video Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-11 | Automatic Asset Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-12 | One-Click Personalization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-13 | Simplified Personalization Review | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-14 | Missing Information Warnings | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-15 | Manual Override Controls | Needs review (not yet classified) | Unverified | — | — | — |
| PM-11-16 | Preview Preparation | Needs review (not yet classified) | Unverified | — | — | — |

## 12. Advanced Mode Enhancements

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-12-01 | Advanced Discovery Settings | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-02 | Quick Discovery Selection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-03 | Deep Discovery Selection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-04 | Complete Discovery Selection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-05 | Custom Category Selection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-06 | Custom Crawl Depth | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-07 | Custom Page Limits | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-08 | Custom Asset Limits | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-09 | Product-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-10 | Service-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-11 | People-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-12 | Logo-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-13 | Location-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-14 | Video-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-15 | Offer-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-16 | Testimonial-Specific Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-17 | Advanced Asset Filters | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-18 | Source URL Inspection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-19 | Confidence Review | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-20 | Manual Business Profile Editing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-21 | Individual Asset Application | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-22 | Advanced Scene Assignments | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-23 | Discovery Refresh | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-24 | Live Discovery Progress | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-25 | Partial Result Review | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-26 | Discovery Cancellation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-27 | Discovery Recovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-28 | Discovery Retry | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-29 | Advanced Demo Video Picker | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-30 | Video Template Search | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-31 | Video Category Filtering | Needs review (not yet classified) | Unverified | — | — | — |
| PM-12-32 | Shared Video Selection | Needs review (not yet classified) | Unverified | — | — | — |

## 13. Bulk Personalization and Campaign Automation

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-13-01 | Bulk Website Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-02 | Bulk Business Research | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-03 | Bulk Contact Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-04 | Bulk Brand Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-05 | Bulk Logo Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-06 | Bulk Product Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-07 | Bulk Service Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-08 | Bulk Asset Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-09 | Bulk Offer Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-10 | Bulk Video Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-11 | Bulk Personalization Plans | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-12 | Bulk Field Population | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-13 | Bulk Logo Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-14 | Bulk Product Image Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-15 | Bulk Service Image Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-16 | Bulk Background Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-17 | Bulk Brand Color Application | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-18 | Bulk Brand Font Recommendations | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-19 | Bulk Headline Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-20 | Bulk CTA Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-21 | Bulk Speech Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-22 | Bulk Scene Assignment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-23 | Bulk Opening Frame Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-24 | Bulk Closing Frame Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-25 | Bulk Video Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-26 | 30-Business Campaigns | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-27 | 100-Business Campaigns | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-13-28 | 250-Business Campaigns | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-13-29 | 500-Business Campaigns | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-13-30 | Individual Business Status | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-31 | Campaign Progress Tracking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-32 | Incremental Campaign Results | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-33 | Campaign Cancellation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-34 | Interrupted Campaign Recovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-35 | Failed Business Retry | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-36 | Duplicate Processing Prevention | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-37 | Campaign Cache Reuse | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-38 | Individual Readiness Assessment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-39 | Campaign Readiness Assessment | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-40 | Campaign-Wide Review | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-41 | Campaign-Wide Approval | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-42 | Missing Asset Exceptions | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-43 | Low-Confidence Exceptions | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-44 | Individual Business Overrides | Needs review (not yet classified) | Unverified | — | — | — |
| PM-13-45 | Manual Selection Preservation | Needs review (not yet classified) | Unverified | — | — | — |

## 14. Persistent Business Intelligence and Approval Synchronization

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-14-01 | Saved Business Research | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-02 | Saved Brand Profiles | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-03 | Saved Asset References | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-04 | Saved Product Catalogs | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-05 | Saved Service Catalogs | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-06 | Saved Contact Information | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-07 | Saved Promotional Information | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-08 | Saved Marketing Intelligence | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-09 | Saved Business Summaries | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-10 | Saved Personalization Plans | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-11 | Persistent Bulk Approvals | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-12 | Cross-Device Synchronization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-13 | Cross-Tab Synchronization | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-14 | Approval Revision Tracking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-15 | Approval Conflict Detection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-16 | Approval Conflict Recovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-17 | Approval Conflict Resolution | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-18 | Manual Override Persistence | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-19 | Local Cache Recovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-20 | Discovery Cache Reuse | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-21 | Business Profile Refresh | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-22 | Discovery Timestamp Tracking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-23 | Source URL Tracking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-24 | Extraction Method Tracking | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-25 | Source Provenance | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-26 | Authenticated Data Ownership | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-27 | Cross-Account Data Isolation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-14-28 | Shared Modal Compatibility | Needs review (not yet classified) | Unverified | — | — | — |

## 15. Free Browser-Based Asset Preparation

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-15-01 | Automatic Background Removal | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-02 | Transparent Logo Preparation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-03 | Image Cropping | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-04 | Image Resizing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-05 | Image Compression | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-06 | Image Format Conversion | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-07 | Image Transparency Verification | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-08 | Image Aspect-Ratio Analysis | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-09 | Image Quality Analysis | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-10 | Exact Image Fingerprinting | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-11 | Similar Image Fingerprinting | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-12 | Automatic Text Fitting | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-13 | Brand Font Rendering | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-14 | Local Image Classification | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-15 | Local Face Detection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-16 | Browser-Based Audio Processing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-17 | Browser-Based Media Processing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-18 | Background Asset Processing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-15-19 | Preview and Export Consistency | Needs review (not yet classified) | Unverified | — | — | — |

## 16. Scrapling and Beam Cloud Backend Features

| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |
|---|---|---|---|---|---|---|
| PM-16-01 | Native Python Scrapling | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-16-02 | Free-First Discovery Pipeline | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-03 | Static HTML Extraction | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-04 | Dynamic Website Extraction | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-05 | Adaptive Website Matching | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-06 | Intelligent Link Extraction | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-07 | Structured Data Processing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-08 | Request Fingerprinting | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-09 | Persistent Discovery Caching | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-10 | Shared Crawl Processing | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-11 | Duplicate Request Prevention | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-12 | Automatic Request Retry | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-13 | Per-Domain Throttling | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-14 | Bounded Concurrent Discovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-15 | Background Discovery Jobs | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-16 | Incremental Result Delivery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-17 | Partial Result Preservation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-18 | Persistent Job Checkpoints | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-19 | Interrupted Job Recovery | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-20 | Discovery Cancellation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-21 | Discovery Timeout Handling | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-22 | Failed Discovery Retry | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-23 | Website Access Restriction Detection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-24 | Robots.txt Compliance | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-25 | CAPTCHA Detection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-26 | Secure URL Validation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-27 | SSRF Protection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-28 | Redirect Validation | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-29 | Browser Subrequest Protection | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-30 | Existing Discovery Fallback | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-31 | Optional Paid Discovery Fallback | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-32 | On-Demand Beam Processing | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-16-33 | Scale-to-Zero Processing | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-16-34 | Per-User Discovery Limits | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-35 | Compute Budget Controls | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-36 | Discovery Usage Reporting | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-37 | Deployment Version Reporting | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-16-38 | Shared Backend Infrastructure | Needs review (not yet classified) | Unverified | — | — | Needs the redeployed worker and live runs; not verifiable in this sandbox. |
| PM-16-39 | AI-Credit-Free Website Research | Needs review (not yet classified) | Unverified | — | — | — |
| PM-16-40 | AI-Credit-Free Asset Discovery | Needs review (not yet classified) | Unverified | — | — | — |
