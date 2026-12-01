import type {
  AmcContractView,
  Customer,
  Generator,
  Payment,
  Profile,
  RepairInvoice,
  VisitView,
} from '../../types/database'

export interface ReportsDataset {
  customers: Customer[]
  generators: Generator[]
  contracts: AmcContractView[]
  visits: VisitView[]
  invoices: RepairInvoice[]
  payments: Payment[]
  profiles: Profile[]
  customerMap: Map<string, Customer>
  generatorMap: Map<string, Generator>
  contractMap: Map<string, AmcContractView>
  profileMap: Map<string, Profile>
  paymentsByInvoice: Map<string, Payment[]>
  todayIST: string
  currentMonthIST: string
}

export interface DateRange {
  from: string
  to: string
}
