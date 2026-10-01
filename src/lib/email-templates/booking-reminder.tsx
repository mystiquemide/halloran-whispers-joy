import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'

export interface BookingReminderProps {
  firstName?: string
  dayLabel?: string
  timeLabel?: string
  appliance?: string
  postcode?: string
  statusUrl?: string
}

function BookingReminder({
  firstName = 'there',
  dayLabel = 'tomorrow',
  timeLabel = '',
  appliance = 'appliance',
  postcode = '',
  statusUrl = '',
}: BookingReminderProps) {
  return (
    <Html lang="en-GB">
      <Head />
      <Preview>Sam is with you {dayLabel} {timeLabel} (UK time)</Preview>
      <Body style={{ backgroundColor: '#faf9f1', margin: 0, padding: '24px 0' }}>
        <Container
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e8e4d8',
            borderRadius: '16px',
            margin: '0 auto',
            maxWidth: '520px',
            padding: '32px 28px',
          }}
        >
          <Text style={{ color: '#bc2823', fontSize: '13px', fontWeight: 700, letterSpacing: '0.08em', margin: '0 0 4px', textTransform: 'uppercase' }}>
            Halloran Appliance Repair
          </Text>
          <Heading as="h1" style={{ color: '#2a1d18', fontSize: '24px', fontWeight: 600, lineHeight: '30px', margin: '0 0 16px' }}>
            See you {dayLabel}, {firstName}
          </Heading>
          <Text style={{ color: '#2a1d18', fontSize: '15px', lineHeight: '22px', margin: '0 0 16px' }}>
            A quick reminder that Sam is booked in to look at your {appliance}
            {postcode ? ` at ${postcode}` : ''} {dayLabel}
            {timeLabel ? `, ${timeLabel}` : ''} (UK time).
          </Text>
          <Section
            style={{
              backgroundColor: '#faf9f1',
              borderRadius: '12px',
              margin: '0 0 16px',
              padding: '16px 20px',
            }}
          >
            <Text style={{ color: '#2a1d18', fontSize: '14px', lineHeight: '21px', margin: 0 }}>
              Nothing to prepare. If you can, clear a little space around the {appliance} so Sam can get straight to it.
            </Text>
          </Section>
          <Text style={{ color: '#2a1d18', fontSize: '15px', lineHeight: '22px', margin: '0 0 16px' }}>
            Need to change the time? Reply to the WhatsApp message Sam sent you and he will sort it.
          </Text>
          {statusUrl ? (
            <Text style={{ fontSize: '14px', lineHeight: '20px', margin: '0 0 8px' }}>
              <Link href={statusUrl} style={{ color: '#bc2823', fontWeight: 600 }}>
                Check your booking status
              </Link>
            </Text>
          ) : null}
          <Hr style={{ borderColor: '#e8e4d8', margin: '20px 0' }} />
          <Text style={{ color: '#8a7d74', fontSize: '12px', lineHeight: '18px', margin: 0 }}>
            Halloran Appliance Repair, Stockport. You are getting this because you booked a repair with Sam.
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: BookingReminder,
  subject: (data: Record<string, any>) =>
    `Reminder: Sam is with you ${data['dayLabel'] ?? 'tomorrow'}${data['timeLabel'] ? `, ${data['timeLabel']}` : ''} (UK time)`,
  displayName: 'Booking reminder (evening before)',
  previewData: {
    firstName: 'Alex',
    dayLabel: 'tomorrow, Fri 2 Oct',
    timeLabel: '08:15 to 08:45',
    appliance: 'washing machine',
    postcode: 'SK4 2AA',
    statusUrl: 'https://example.com/r/abc123',
  },
} satisfies TemplateEntry
