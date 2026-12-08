import {DetScoreValidationComponent} from './det-score-validation.component';
import {ComponentFixture, TestBed, fakeAsync} from '@angular/core/testing';
import {UntypedFormControl, UntypedFormGroup, FormsModule, ReactiveFormsModule} from "@angular/forms";
import {ChangeDetectionStrategy, Component} from '@angular/core';
import {By} from '@angular/platform-browser';
import {expect} from 'vitest';


describe('DetScoreValidationComponent', () => {
    let component: DetScoreValidationComponent;
    let fixture: ComponentFixture<DetScoreValidationComponent>;

    beforeEach(() => {
        TestBed.configureTestingModule({
            declarations: [DetScoreValidationComponent],
            imports: [FormsModule, ReactiveFormsModule]
        }).compileComponents();

        fixture = TestBed.createComponent(DetScoreValidationComponent);
        component = fixture.componentInstance;
        component.control = new UntypedFormControl();
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should initialize regex and value correctly', () => {
        component.ngOnInit();
        expect(component.value).toBeNull();
    });

    it('should set value from control if available', () => {
        component.control.setValue('50');
        component.ngOnInit();
        expect(component.value).toBe('50');
    });

    it('should update control value on valid input', () => {
        component.value = '140';
        component.update();
        expect(component.control.value).toBe('140');
        expect(component.error).toBeNull();
    });

    it('should show error and clear input on invalid input', fakeAsync(() => {
        component.value = '170';
        component.update();
        expect(component.control.value).toBe(0);
        expect(component.error).toBe('DET grades are always a whole number between 10 and 160.');
    }));

    it('should set control value to 0 if input is null', () => {
        component.value = null;
        component.update();
        expect(component.control.value).toBe(0);
    });
});

@Component({
    template: `
      <form [formGroup]="form">
        <app-det-score-validation [control]="form.controls.score"></app-det-score-validation>
      </form>`,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class DetScoreValidationComponentHost {
    form = new UntypedFormGroup({score: new UntypedFormControl('100')});
}

describe('DetScoreValidationComponent in a parent reactive form', () => {
    let fixture: ComponentFixture<DetScoreValidationComponentHost>;
    let host: DetScoreValidationComponentHost;
    let input: HTMLInputElement;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            declarations: [DetScoreValidationComponentHost, DetScoreValidationComponent],
            imports: [FormsModule, ReactiveFormsModule]
        }).compileComponents();

        fixture = TestBed.createComponent(DetScoreValidationComponentHost);
        host = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        input = fixture.debugElement.query(By.css('tc-input input')).nativeElement;
    });

    it('should show the parent control value in the input', () => {
        expect(input.value).toBe('100');
    });

    it('should pass a typed valid score to the parent form without marking it dirty', () => {
        input.value = '140';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(host.form.value).toEqual({score: '140'});
        expect(host.form.pristine).toBe(true);
    });
});
