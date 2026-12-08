/*
 * Copyright (c) 2026 Talent Catalog.
 *
 * This program is free software: you can redistribute it and/or modify it under
 * the terms of the GNU General Public License as published by the Free
 * Software Foundation, either version 3 of the License, or any later version.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License
 * for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/.
 */

package org.tctalent.server.integration.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.tctalent.server.integration.helper.TestDataFactory.createAndSaveLanguage;
import static org.tctalent.server.integration.helper.TestDataFactory.createAndSaveLanguageLevel;
import static org.tctalent.server.integration.helper.TestDataFactory.createAndSaveUser;
import static org.tctalent.server.integration.helper.TestDataFactory.createSavedList;

import jakarta.persistence.EntityManager;
import java.io.IOException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.tctalent.server.integration.helper.BaseJpaIntegrationTest;
import org.tctalent.server.integration.helper.PostgresTestContainer;
import org.tctalent.server.model.db.Language;
import org.tctalent.server.model.db.LanguageLevel;
import org.tctalent.server.model.db.SavedList;
import org.tctalent.server.repository.db.LanguageLevelRepository;
import org.tctalent.server.repository.db.LanguageRepository;
import org.tctalent.server.repository.db.SavedListRepository;
import org.tctalent.server.repository.db.UserRepository;

/**
 * Checks that LanguageLevel, and the entities whose sequences it and SavedListLink used to share
 * (Language and SavedList), get their ids from their own sequences, against a database migrated
 * from dump.sql - TC-1597.
 */
class LanguageLevelIdSequenceIntegrationTest extends BaseJpaIntegrationTest {

  @Autowired private EntityManager entityManager;
  @Autowired private LanguageLevelRepository languageLevelRepository;
  @Autowired private LanguageRepository languageRepository;
  @Autowired private SavedListRepository savedListRepository;
  @Autowired private UserRepository userRepository;

  @BeforeAll
  public static void setup() throws IOException, InterruptedException {
    PostgresTestContainer.startContainer();
  }

  @Test
  @DisplayName("a new language level gets an id from language_level_id_seq, above the existing ids")
  void languageLevelUsesItsOwnSequence() {
    long maxIdBefore = queryLong("SELECT COALESCE(MAX(id), 0) FROM language_level");

    LanguageLevel languageLevel = createAndSaveLanguageLevel(languageLevelRepository);

    assertTrue(languageLevel.getId() > maxIdBefore,
        "New language level id should be above the existing ids");
    assertEquals(queryLong("SELECT currval('language_level_id_seq')"), languageLevel.getId());
  }

  @Test
  @DisplayName("a new language still gets an id from language_id_seq")
  void languageUsesItsOwnSequence() {
    Language language = createAndSaveLanguage(languageRepository);

    assertEquals(queryLong("SELECT currval('language_id_seq')"), language.getId());
  }

  @Test
  @DisplayName("a new saved list still gets an id from saved_list_id_seq")
  void savedListUsesItsOwnSequence() {
    // createSavedList() uses user 1, which may not be in the database, so save a user to own it.
    SavedList savedList = createSavedList();
    savedList.setCreatedBy(createAndSaveUser(userRepository));
    savedList = savedListRepository.save(savedList);

    assertEquals(queryLong("SELECT currval('saved_list_id_seq')"), savedList.getId());
  }

  private long queryLong(String sql) {
    return ((Number) entityManager.createNativeQuery(sql).getSingleResult()).longValue();
  }
}
