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

import {
  ChangeDetectionStrategy, Component, DestroyRef, inject, Input, OnChanges, OnInit, SimpleChanges
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {UntypedFormBuilder, UntypedFormGroup} from "@angular/forms";
import {CandidateDependant} from "../../../../../model/candidate";
import {CandidateOpportunity} from "../../../../../model/candidate-opportunity";
import {finalize, Subscription, switchMap, timer} from "rxjs";
import {CandidateOpportunityService} from "../../../../../services/candidate-opportunity.service";
import {CandidateDependantService} from "../../../../../services/candidate-dependant.service";
import {AuthorizationService} from "../../../../../services/authorization.service";

interface PendingEdit {
  ids: number[];
  saving: boolean;
  subscription?: Subscription;
}

@Component({
  selector: 'app-relocating-dependants',
  templateUrl: './relocating-dependants.component.html',
  styleUrls: ['./relocating-dependants.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class RelocatingDependantsComponent implements OnInit, OnChanges {

  @Input() candidateOpp: CandidateOpportunity;
  @Input() candidateId: number;
  form: UntypedFormGroup;
  error: string;
  dependants: CandidateDependant[];
  loading: boolean;
  private readonly destroyRef = inject(DestroyRef);
  private dependantRequest?: Subscription;
  private readonly pendingEdits = new Map<number, PendingEdit>();
  private readonly statsUpdates = new Set<number>();

  constructor(private fb: UntypedFormBuilder,
              private candidateOpportunityService: CandidateOpportunityService,
              private candidateDependantService: CandidateDependantService,
              private authorizationService: AuthorizationService) {}

  ngOnInit(): void {
    this.fetchDependants();
    this.form = this.fb.group({
      relocatingDependantIds: [this.candidateOpp?.relocatingDependantIds],
    });
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({relocatingDependantIds}) => this.scheduleSave(relocatingDependantIds));
  }

  ngOnChanges(changes: SimpleChanges): void {
    const previousId = changes.candidateOpp?.previousValue?.id;
    const newCase = changes.candidateOpp && previousId !== this.candidateOpp?.id;
    if (!this.form || (!changes.candidateId && !newCase)) {
      return;
    }

    this.error = null;
    const pending = this.pendingEdits.get(this.candidateOpp?.id);
    this.form.reset({
      relocatingDependantIds: pending ? pending.ids : this.candidateOpp?.relocatingDependantIds
    }, {emitEvent: false});
    this.fetchDependants();
  }

  fetchDependants() {
    this.dependantRequest?.unsubscribe();
    this.dependants = [];
    this.loading = true;
    this.dependantRequest = this.candidateDependantService.list(this.candidateId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading = false)
    ).subscribe({
      next: results => this.dependants = results,
      error: error => this.error = error
    });
  }

  isReadOnly(): boolean {
    return this.authorizationService.isReadOnly();
  }

  get typing(): boolean {
    return this.pendingEdits.get(this.candidateOpp?.id)?.saving === false;
  }

  get saving(): boolean {
    return this.pendingEdits.get(this.candidateOpp?.id)?.saving === true;
  }

  private scheduleSave(ids: number[]): void {
    const opportunity = this.candidateOpp;
    const id = opportunity?.id;
    if (id == null) {
      return;
    }

    // Debounce within one case. Editing another case must not cancel this save.
    this.pendingEdits.get(id)?.subscription?.unsubscribe();
    const edit: PendingEdit = {ids, saving: false};
    this.pendingEdits.set(id, edit);
    this.error = null;
    edit.subscription = timer(1000).pipe(
      switchMap(() => {
        edit.saving = true;
        return this.candidateOpportunityService.updateRelocatingDependants(id, {
          id, relocatingDependantIds: ids
        });
      }),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.pendingEdits.delete(id))
    ).subscribe({
      next: () => {
        opportunity.relocatingDependantIds = ids;
        if (this.candidateOpp?.id === id) {
          this.candidateOpp.relocatingDependantIds = ids;
        }
      },
      error: error => {
        if (this.candidateOpp?.id === id) {
          this.error = error;
        }
      }
    });
  }

  get updatingSf(): boolean {
    return this.statsUpdates.has(this.candidateOpp?.id);
  }

  requestSfCaseRelocationInfoUpdate() {
    const id = this.candidateOpp?.id;
    if (id == null || this.updatingSf) {
      return;
    }
    this.error = null;
    this.statsUpdates.add(id);
    this.candidateOpportunityService.updateSfCaseRelocationInfo(id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.statsUpdates.delete(id))
    ).subscribe({
      error: error => {
        if (this.candidateOpp?.id === id) {
          this.error = error;
        }
      }
    });
  }
}
