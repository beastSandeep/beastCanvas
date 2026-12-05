/**
 * Represents a person.
 *
 * @example
 * ```ts
 * const person = new Person("Sandeep");
 * console.log(person.greet());
 * // Hello, Sandeep!
 * ```
 */
export class Person {
  /**
   * Creates a new Person.
   *
   * @param name - The person's name.
   */
  constructor(public name: string) {}

  /**
   * Returns a greeting message.
   *
   * @returns A greeting containing the person's name.
   */
  greet(): string {
    return `Hello, ${this.name}!`;
  }
}
